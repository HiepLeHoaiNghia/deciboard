import { type IncomingHttpHeaders, type IncomingMessage, type OutgoingHttpHeaders, request as httpRequest, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

import type { TargetHeaders } from '../cli/target-headers';
import { cookiesFor, rememberCookies } from './cookie-jar';
import { injectScript, isHtml, rewriteLocation, stripFraming } from './inject';

const DECODERS: Record<string, (data: Buffer) => Buffer> = {
  gzip: gunzipSync,
  'x-gzip': gunzipSync,
  deflate: inflateSync,
  br: brotliDecompressSync
};

/** Joins `given` cookie pairs ahead of `browser`, omitting exact duplicate pairs already in `given`. */
function joinCookieHeaders(given: string, browser: string): string {
  const seen = new Set(
    given
      .split(';')
      .map((pair) => pair.trim())
      .filter(Boolean)
  );
  const rest = browser
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => pair !== '' && !seen.has(pair));
  return rest.length > 0 ? `${given}; ${rest.join('; ')}` : given;
}

/** Merges opt-in `injectCookies` into upstream headers without mutating `targetHeaders` or emitting Set-Cookie for `--cookie`. */
export function mergeUpstreamHeaders(
  targetHeaders: TargetHeaders | undefined,
  injectCookies: readonly string[] | undefined
): TargetHeaders | undefined {
  if (!injectCookies || injectCookies.length === 0) return targetHeaders;
  const injected = injectCookies.join('; ');
  const existing = targetHeaders?.cookie;
  return {
    ...targetHeaders,
    cookie: existing ? joinCookieHeaders(existing, injected) : injected
  };
}

const setCookieLinesOf = (injectCookies: readonly string[]): string[] =>
  injectCookies.map((pair) => `${pair}; Path=/; SameSite=Lax`);

function appendSetCookies(existing: OutgoingHttpHeaders['set-cookie'], extra: readonly string[]): string[] {
  const current = existing === undefined ? [] : Array.isArray(existing) ? existing.map(String) : [String(existing)];
  return [...current, ...extra];
}

/**
 * What the target is sent: its own Host and Origin, no compression (the page is rewritten), no conditional request (so a 304 never hides
 * the injection), and the headers the person gave (`--header`, `--cookie`), which win over what the browser sent; a given cookie goes
 * before the ones the browser holds, so a session the page set is kept. For a target on another machine the browser's cookies are
 * reduced to the ones that target set itself (see `cookie-jar.ts`).
 */
export function upstreamHeaders(from: IncomingHttpHeaders, target: URL, extra: TargetHeaders): IncomingHttpHeaders {
  const headers: IncomingHttpHeaders = { ...from, host: target.host, 'accept-encoding': 'identity' };
  const cookie = cookiesFor(target, from.cookie);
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
    headers[name] = name === 'cookie' && typeof headers.cookie === 'string' ? joinCookieHeaders(value, headers.cookie) : value;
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
  const upstream = send(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || undefined,
      method: req.method,
      path: req.url,
      headers: upstreamHeaders(req.headers, target, forwardedExtra)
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
        res.writeHead(status, answer.statusMessage, headers);
        answer.pipe(res);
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
            const injectedSetCookies = setCookieLinesOf(injectCookies);
            rememberCookies(target, injectedSetCookies);
            headers['set-cookie'] = appendSetCookies(headers['set-cookie'], injectedSetCookies);
          }
          res.writeHead(status, answer.statusMessage, headers);
          res.end(body);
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
export function proxyUpgrade(req: IncomingMessage, client: Socket, head: Buffer, target: URL, extra: TargetHeaders = {}): void {
  const secure = target.protocol === 'https:';
  const port = Number(target.port) || (secure ? 443 : 80);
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
        const kept = cookiesFor(target, value);
        if (kept === undefined) continue; // a cookie the person gave is added after the loop
        value = kept;
      }
      if (Object.hasOwn(extra, key)) {
        value = key === 'cookie' ? joinCookieHeaders(extra[key], value) : extra[key];
        given[key] = true;
      }
      lines.push(`${name}: ${value}`);
    }
    for (const [name, value] of Object.entries(extra)) if (!given[name]) lines.push(`${name}: ${value}`);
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
