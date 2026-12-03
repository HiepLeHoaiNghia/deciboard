// @vitest-environment node
import { EventEmitter } from 'node:events';
import type { IncomingHttpHeaders, IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';
import { PassThrough } from 'node:stream';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { capturedRequests, nextResponse } = vi.hoisted(() => ({
  capturedRequests: [] as Array<{ headers?: IncomingHttpHeaders }>,
  nextResponse: {
    statusCode: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' } as IncomingHttpHeaders,
    body: '<!doctype html><html><body><h1>Remote</h1></body></html>'
  }
}));

vi.mock('node:https', () => ({
  request: (options: { headers?: IncomingHttpHeaders }, onResponse: (res: EventEmitter) => void) => {
    capturedRequests.push({ headers: options.headers });
    const req = new PassThrough();
    queueMicrotask(() => {
      const res = new PassThrough() as PassThrough & {
        statusCode: number;
        statusMessage: string;
        headers: IncomingHttpHeaders;
      };
      res.statusCode = nextResponse.statusCode;
      res.statusMessage = 'OK';
      res.headers = { ...nextResponse.headers };
      onResponse(res);
      res.end(nextResponse.body);
    });
    return req;
  }
}));

import { cookiesFor } from './cookie-jar';
import { proxyRequest } from './proxy';

function runProxy(
  target: URL,
  extra: Record<string, string>,
  injectCookies?: string[],
  browserHeaders: IncomingHttpHeaders = {}
): Promise<{ status: number; headers: OutgoingHttpHeaders; body: string }> {
  return new Promise((resolve) => {
    const req = new PassThrough() as unknown as IncomingMessage;
    req.method = 'GET';
    req.url = target.pathname;
    req.headers = { ...browserHeaders };
    const chunks: Buffer[] = [];
    let status = 0;
    let headers: OutgoingHttpHeaders = {};
    const res = new PassThrough() as unknown as ServerResponse;
    res.writeHead = ((code: number, _msg?: unknown, hdrs?: OutgoingHttpHeaders) => {
      status = code;
      headers = (typeof _msg === 'object' && _msg !== null ? _msg : hdrs ?? {}) as OutgoingHttpHeaders;
      return res;
    }) as ServerResponse['writeHead'];
    res.on('data', (chunk: Buffer) => chunks.push(chunk));
    res.on('finish', () => resolve({ status, headers, body: Buffer.concat(chunks).toString('utf8') }));

    proxyRequest(req, res, target, '/__rb/review-board-page.js', extra, 'http://127.0.0.1:4747', injectCookies);
    (req as unknown as PassThrough).end();
  });
}

describe('remote target cookie isolation with --inject-cookie', () => {
  beforeEach(() => {
    capturedRequests.length = 0;
    nextResponse.statusCode = 200;
    nextResponse.headers = { 'content-type': 'text/html; charset=utf-8' };
    nextResponse.body = '<!doctype html><html><body><h1>Remote</h1></body></html>';
  });

  it('R1: emits Set-Cookie without poisoning cookie-jar, and a second request never leaks local cookies sharing the injected name or other local cookies to the remote target', async () => {
    const remote = new URL('https://staging.acme.example/app');
    nextResponse.headers = {
      'content-type': 'text/html; charset=utf-8',
      'set-cookie': ['upstream_c=1; Domain=staging.acme.example; Path=/']
    };

    // Request 1: initial HTML load emits Set-Cookie and forwards injected cookies upstream
    const first = await runProxy(remote, {}, ['jwt=eyJ.remote==', 'role=admin']);
    expect(first.status).toBe(200);
    expect(first.headers['set-cookie']).toEqual([
      'upstream_c=1; Path=/',
      'jwt=eyJ.remote==; Path=/; SameSite=Lax',
      'role=admin; Path=/; SameSite=Lax'
    ]);
    expect(capturedRequests.at(-1)?.headers?.cookie).toBe('jwt=eyJ.remote==; role=admin');

    // Injected names must NOT be added to cookie-jar (only upstream_c was set by the remote target)
    expect(cookiesFor(remote, 'jwt=LOCAL_SECRET; other=LOCAL_ONLY; upstream_c=1')).toBe('upstream_c=1');

    // Request 2: browser sends another local 127.0.0.1 service's jwt=LOCAL_SECRET (e.g. Path=/api),
    // unrelated local cookie, upstream_c, and the injected cookie; neither LOCAL_SECRET nor LOCAL_ONLY reaches remote
    nextResponse.headers = { 'content-type': 'application/json; charset=utf-8' };
    nextResponse.body = '{"ok":true}';
    const second = await runProxy(
      new URL('https://staging.acme.example/api/me'),
      {},
      ['jwt=eyJ.remote==', 'role=admin'],
      { cookie: 'jwt=LOCAL_SECRET; other=LOCAL_ONLY; jwt=eyJ.remote==' }
    );
    expect(second.status).toBe(200);
    expect(second.headers['set-cookie']).toBeUndefined();
    const sentSecond = capturedRequests.at(-1)?.headers?.cookie ?? '';
    expect(sentSecond).toBe('jwt=eyJ.remote==; role=admin');
    expect(sentSecond).not.toContain('LOCAL_SECRET');
    expect(sentSecond).not.toContain('LOCAL_ONLY');

    // Even on the exact same URL object where upstream_c was remembered, only upstream_c + injected cookies go upstream
    await runProxy(remote, {}, ['jwt=eyJ.remote==', 'role=admin'], {
      cookie: 'jwt=LOCAL_SECRET; other=LOCAL_ONLY; upstream_c=1; jwt=eyJ.remote=='
    });
    const sentThird = capturedRequests.at(-1)?.headers?.cookie ?? '';
    expect(sentThird).toBe('jwt=eyJ.remote==; role=admin; upstream_c=1');
    expect(sentThird).not.toContain('LOCAL_SECRET');
    expect(sentThird).not.toContain('LOCAL_ONLY');
  });

  it('R2: plain --cookie (without injectCookies) neither emits Set-Cookie nor adds the cookie name to cookie-jar.ts', async () => {
    const remote = new URL('https://ssr-only.acme.example/app');
    const reply = await runProxy(remote, { cookie: 'ssr_sid=only-upstream' });
    expect(reply.status).toBe(200);
    expect(reply.headers['set-cookie']).toBeUndefined();
    expect(capturedRequests.at(-1)?.headers?.cookie).toBe('ssr_sid=only-upstream');
    expect(cookiesFor(remote, 'ssr_sid=only-upstream; other=1')).toBeUndefined();
  });

  it('R3: non-HTML remote responses do not emit Set-Cookie while still forwarding injected cookies upstream', async () => {
    const remote = new URL('https://api.acme.example/data.json');
    nextResponse.headers = { 'content-type': 'application/json; charset=utf-8' };
    nextResponse.body = '{"ok":true}';

    const reply = await runProxy(remote, {}, ['jwt=eyJ.remote==']);
    expect(reply.status).toBe(200);
    expect(reply.headers['set-cookie']).toBeUndefined();
    expect(capturedRequests.at(-1)?.headers?.cookie).toBe('jwt=eyJ.remote==');
  });
});
