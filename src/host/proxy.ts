// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { pipeline } from 'node:stream';
import { type IncomingHttpHeaders, type IncomingMessage, request as httpRequest, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

import type { TargetHeaders } from '../cli/target-headers';
import { cookiesFor, rememberCookies } from './cookie-jar';
import { compressBody, encoderFor, encodingFor, markEncoded } from './compress';
import { injectScript, isHtml, rewriteLocation, stripFraming } from './inject';
import {
  appendSetCookies,
  injectedNamesOf,
  joinCookieHeaders,
  mergeUpstreamHeaders,
  setCookieLinesOf,
  splitCookiePairs,
  stripCookieNames
} from './proxy-cookies';

export { mergeUpstreamHeaders } from './proxy-cookies';

const DECODERS: Record<string, (data: Buffer) => Buffer> = {
  gzip: gunzipSync,
  'x-gzip': gunzipSync,
  deflate: inflateSync,
  br: brotliDecompressSync
};

/**
 * What the target is sent: its own Host and Origin, no compression (the page is rewritten), no conditional request (so a 304 never hides
 * the injection), and the headers the person gave (`--header`, `--cookie`), which win over what the browser sent; a given cookie goes
 * before the ones the browser holds, so a session the page set is kept. For a target on another machine the browser's cookies are
 * reduced to the ones that target set itself (see `cookie-jar.ts`).
 */
export function upstreamHeaders(
  from: IncomingHttpHeaders,
  target: URL,
  extra: TargetHeaders,
  dropBrowserCookieNames: ReadonlySet<string> = new Set()
): IncomingHttpHeaders {
  const headers: IncomingHttpHeaders = { ...from, host: target.host, 'accept-encoding': 'identity' };
  const cookie = stripCookieNames(cookiesFor(target, from.cookie), dropBrowserCookieNames);
  if (cookie === undefined) delete headers.cookie;
  else headers.cookie = cookie;
  delete headers['if-none-match'];
  delete headers['if-modified-since'];
  if (typeof headers.origin === 'string' && headers.origin !== 'null') {
    headers.origin = target.origin;
  }
  if (typeof headers.referer === 'string') {
    try {
      const referer = new URL(headers.referer);
      headers.referer = `${target.origin}${referer.pathname}${referer.search}`;
    } catch {
      delete headers.referer;
    }
  }
  for (const [name, value] of Object.entries(extra)) {
    headers[name] = name === 'cookie' ? joinCookieHeaders(value, typeof headers.cookie === 'string' ? headers.cookie : '') : value;
  }
  return headers;
}

const failure = (response: ServerResponse, target: URL, error: Error) => {
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(502, { 'content-type': 'text/html; charset=utf-8' });
  response.end(
    `<!doctype html><meta charset="utf-8"><title>Target unreachable</title><body style="font:16px system-ui;padding:24px">` +
      `<h1>The review board cannot reach the page</h1><p>Nothing answered at <b>${target.origin}</b>: ${error.message.replace(/</g, '&lt;')}</p>` +
      `<p>Start the page under review, then reload this frame.</p></body>`
  );
};

/** Forwards a request to the target, takes the framing headers off the answer and puts the page script into an HTML page. */
export function proxyRequest(
  req: IncomingMessage,
  res: ServerResponse,
  target: URL,
  scriptSrc: string,
  extra: TargetHeaders = {},
  ancestors = '',
  injectCookies: readonly string[] = []
): void {
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const forwardedExtra = mergeUpstreamHeaders(extra, injectCookies) ?? {};
  const dropNames = injectedNamesOf(injectCookies);
  const upstream = send(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || undefined,
      method: req.method,
      path: req.url,
      headers: upstreamHeaders(req.headers, target, forwardedExtra, dropNames)
    },
    (answer) => {
      rememberCookies(target, answer.headers['set-cookie']);
      const headers = stripFraming(answer.headers, ancestors);
      const status = answer.statusCode ?? 502;
      if (typeof headers.location === 'string') {
        headers.location = rewriteLocation(headers.location, target.origin);
      }
      const rewrites =
        isHtml(answer.headers['content-type']) && req.method !== 'HEAD' && status !== 304 && status !== 204;
      if (!rewrites) {
        const encoding = encodingFor(req.headers['accept-encoding'], req.method, status, headers);
        if (encoding) markEncoded(headers, encoding);
        res.writeHead(status, answer.statusMessage, headers);
        if (encoding) pipeline(answer, encoderFor(encoding), res, () => res.destroy());
        else answer.pipe(res);
        return;
      }
      const parts: Buffer[] = [];
      answer.on('data', (part: Buffer) => parts.push(part));
      answer.on('error', (error) => failure(res, target, error));
      answer.on('end', () => {
        try {
          const encoding = String(answer.headers['content-encoding'] ?? '').toLowerCase();
          const raw = Buffer.concat(parts);
          const decoded = DECODERS[encoding] ? DECODERS[encoding](raw) : raw;
          const body = Buffer.from(injectScript(decoded.toString('utf8'), scriptSrc));
          delete headers['content-encoding'];
          delete headers['transfer-encoding'];
          delete headers.etag;
          headers['content-length'] = body.length;
          if (injectCookies.length > 0) {
            headers['set-cookie'] = appendSetCookies(headers['set-cookie'], setCookieLinesOf(injectCookies));
          }
          const outEncoding = encodingFor(req.headers['accept-encoding'], req.method, status, headers);
          if (outEncoding) markEncoded(headers, outEncoding);
          const sent = outEncoding ? compressBody(body, outEncoding) : body;
          if (outEncoding) headers['content-length'] = sent.length;
          res.writeHead(status, answer.statusMessage, headers);
          res.end(sent);
        } catch (error) {
          failure(res, target, error as Error);
        }
      });
    }
  );
  upstream.on('error', (error) => failure(res, target, error));
  req.pipe(upstream);
}

/** A WebSocket (or any other upgrade) goes through as raw bytes after the request head, so a dev server's reload socket keeps working. */
export function proxyUpgrade(
  req: IncomingMessage,
  client: Socket,
  head: Buffer,
  target: URL,
  extra: TargetHeaders = {},
  injectCookies: readonly string[] = []
): void {
  const secure = target.protocol === 'https:';
  const port = Number(target.port) || (secure ? 443 : 80);
  const forwardedExtra = mergeUpstreamHeaders(extra, injectCookies) ?? {};
  const dropNames = injectedNamesOf(injectCookies);
  const onConnect = () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    const given: Record<string, true> = {};
    for (let at = 0; at < req.rawHeaders.length; at += 2) {
      const name = req.rawHeaders[at];
      const key = name.toLowerCase();
      let value = /^host$/i.test(name)
        ? target.host
        : /^origin$/i.test(name)
          ? target.origin
          : req.rawHeaders[at + 1];
      if (key === 'cookie') {
        const kept = stripCookieNames(cookiesFor(target, value), dropNames);
        if (kept === undefined) continue; // a cookie the person gave is added after the loop
        value = kept;
      }
      if (Object.hasOwn(forwardedExtra, key)) {
        value = key === 'cookie' ? joinCookieHeaders(forwardedExtra[key], value) : forwardedExtra[key];
        given[key] = true;
      }
      lines.push(`${name}: ${value}`);
    }
    for (const [name, value] of Object.entries(forwardedExtra)) {
      if (!given[name]) lines.push(`${name}: ${name === 'cookie' ? splitCookiePairs(value).join('; ') : value}`);
    }
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    upstream.write(head);
    upstream.pipe(client);
    client.pipe(upstream);
  };
  const upstream = secure
    ? tlsConnect({ host: target.hostname, port, servername: target.hostname }, onConnect)
    : netConnect({ host: target.hostname, port }, onConnect);
  const drop = () => {
    client.destroy();
    upstream.destroy();
  };
  upstream.on('error', drop);
  client.on('error', drop);
  upstream.on('close', () => client.destroy());
  client.on('close', () => upstream.destroy());
}
