// @vitest-environment node
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Host, type HostOptions, startHost } from './server';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.super-secret-9f3a==';
const SSR_SECRET = 'httponly-ssr-secret-42';

let target: Server;
let targetUrl: string;
const received: Array<{ path: string; headers: IncomingHttpHeaders }> = [];

const work = mkdtempSync(join(tmpdir(), 'rb-inject-cookie-'));
const boardDir = join(work, 'board');
const pageScript = join(work, 'page.js');
const roundPath = join(work, 'round.json');

type HttpReply = { status: number; headers: IncomingHttpHeaders; text: string };

const sendReq = (url: string, options: { method?: string; headers?: Record<string, string> } = {}): Promise<HttpReply> =>
  new Promise((resolve, reject) => {
    const req = request(url, { method: options.method ?? 'GET', headers: options.headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () =>
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          text: Buffer.concat(chunks).toString('utf8')
        })
      );
    });
    req.on('error', reject);
    req.end();
  });

beforeAll(async () => {
  mkdirSync(boardDir);
  writeFileSync(join(boardDir, 'board.js'), '/* board */');
  writeFileSync(join(boardDir, 'board.css'), '/* css */');
  writeFileSync(pageScript, '/* page script */');
  copyFileSync(join(import.meta.dirname, 'fixtures/round.json'), roundPath);

  target = createServer((req, res) => {
    const path = req.url ?? '/';
    received.push({ path, headers: req.headers });

    if (path === '/app.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      return res.end('console.log("app");');
    }
    if (path === '/styles.css') {
      res.writeHead(200, { 'content-type': 'text/css; charset=utf-8' });
      return res.end('body { margin: 0; }');
    }
    if (path === '/api/me') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ cookie: req.headers.cookie ?? '' }));
    }
    if (path === '/no-content') {
      res.writeHead(204, { 'content-type': 'text/html; charset=utf-8' });
      return res.end();
    }
    if (path === '/not-modified') {
      res.writeHead(304, { 'content-type': 'text/html; charset=utf-8' });
      return res.end();
    }
    if (path === '/with-upstream-cookie') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'set-cookie': ['upstream_sid=u1; Domain=example.com; Path=/; HttpOnly', 'prefs=compact; Path=/']
      });
      return res.end('<!doctype html><html><body><h1>With Upstream Cookie</h1></body></html>');
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body><h1>Dashboard</h1></body></html>');
  });

  await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
  targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}`;
});

afterAll(async () => {
  target.closeAllConnections();
  await new Promise((done) => target.close(done));
  rmSync(work, { recursive: true, force: true });
});

const open = (extra: Partial<HostOptions> = {}, path = '/dashboard') =>
  startHost({
    roundPath,
    target: `${targetUrl}${path}`,
    port: 0,
    assets: { boardDir, pageScript },
    ...extra
  });

describe('client-side cookie injection (--inject-cookie)', () => {
  let host: Host;

  beforeAll(async () => {
    host = await open({ injectCookies: [`jwt_access_token=${JWT}`, 'theme=dark'] });
  });

  afterAll(() => host.close());

  const at = (path: string) => `${host.proxyUrl}${path}`;

  it('I1: emits Set-Cookie with Path=/ and SameSite=Lax on proxied HTML responses (preserving "=" in JWT/base64), and NOT on non-HTML/HEAD/204/304', async () => {
    const html = await sendReq(at('/dashboard'));
    expect(html.status).toBe(200);
    expect(html.headers['set-cookie']).toEqual([
      `jwt_access_token=${JWT}; Path=/; SameSite=Lax`,
      'theme=dark; Path=/; SameSite=Lax'
    ]);
    for (const line of html.headers['set-cookie'] ?? []) {
      expect(line).not.toMatch(/HttpOnly/i);
      expect(line).not.toMatch(/Secure/i);
    }

    for (const path of ['/app.js', '/api/me', '/styles.css', '/no-content', '/not-modified']) {
      const reply = await sendReq(at(path));
      expect(reply.headers['set-cookie'], path).toBeUndefined();
    }

    const head = await sendReq(at('/dashboard'), { method: 'HEAD' });
    expect(head.headers['set-cookie']).toBeUndefined();
  });

  it('I2: preserves upstream Set-Cookie headers alongside injected ones', async () => {
    const html = await sendReq(at('/with-upstream-cookie'));
    expect(html.status).toBe(200);
    expect(html.headers['set-cookie']).toEqual([
      'upstream_sid=u1; Path=/; HttpOnly',
      'prefs=compact; Path=/',
      `jwt_access_token=${JWT}; Path=/; SameSite=Lax`,
      'theme=dark; Path=/; SameSite=Lax'
    ]);
  });

  it('I3: forwards injected cookies upstream on HTTP, WebSocket upgrades, and --watch polls, stripping any browser cookie sharing an injected name', async () => {
    received.length = 0;
    await sendReq(at('/dashboard'), { headers: { cookie: 'browser_pref=1' } });
    expect(received.at(-1)?.headers.cookie).toBe(`jwt_access_token=${JWT}; theme=dark; browser_pref=1`);

    // Browser cookie sharing an injected name (stale or from another local service) is stripped by name
    received.length = 0;
    await sendReq(at('/api/me'), {
      headers: { cookie: `jwt_access_token=LOCAL_STALE_SECRET; theme=light; browser_pref=1` }
    });
    expect(received.at(-1)?.headers.cookie).toBe(`jwt_access_token=${JWT}; theme=dark; browser_pref=1`);
    expect(received.at(-1)?.headers.cookie).not.toContain('LOCAL_STALE_SECRET');

    // WebSocket upgrade forwarding + stripping stale browser cookie with same name
    const upgraded = new Promise<IncomingHttpHeaders>((resolve) => {
      target.once('upgrade', (req, socket) => {
        socket.on('error', () => undefined);
        socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
        resolve(req.headers);
      });
    });
    const wsReq = request(at('/hmr'), {
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', cookie: 'jwt_access_token=LOCAL_STALE_SECRET; browser_pref=1' }
    });
    wsReq.on('upgrade', (_res, socket) => {
      socket.on('error', () => undefined);
      socket.destroy();
    });
    wsReq.on('error', () => undefined);
    wsReq.end();
    try {
      const wsHeaders = await upgraded;
      expect(wsHeaders.cookie).toBe(`jwt_access_token=${JWT}; theme=dark; browser_pref=1`);
      expect(wsHeaders.cookie).not.toContain('LOCAL_STALE_SECRET');
    } finally {
      wsReq.destroy();
    }

    // --watch poll forwarding
    const watchedHost = await open({ watch: true, watchEveryMs: 15, injectCookies: [`jwt_access_token=${JWT}`] });
    const streamController = new AbortController();
    try {
      received.length = 0;
      const ssePromise = fetch(`http://127.0.0.1:${watchedHost.port}/__rb/watch`, {
        signal: streamController.signal
      }).catch(() => undefined);
      for (let i = 0; i < 50 && received.length === 0; i += 1) {
        await new Promise((done) => setTimeout(done, 20));
      }
      expect(received.length).toBeGreaterThan(0);
      expect(received.some((entry) => entry.headers.cookie?.includes(`jwt_access_token=${JWT}`))).toBe(true);
      streamController.abort();
      await ssePromise;
    } finally {
      await watchedHost.close();
    }
  });

  it('I4: coexists with --cookie without leaking --cookie into Set-Cookie, deduplicates colliding names (--inject-cookie wins), normalizes trailing ";", and plain --cookie never emits Set-Cookie', async () => {
    const bothHost = await open({
      targetHeaders: { cookie: `ssr_sid=${SSR_SECRET}; jwt_access_token=old-from-cookie;` },
      injectCookies: [`jwt_access_token=${JWT}`]
    });
    try {
      received.length = 0;
      const html = await sendReq(`${bothHost.proxyUrl}/dashboard`, {
        headers: { cookie: 'jwt_access_token=browser-stale; theme=dark' }
      });
      expect(html.headers['set-cookie']).toEqual([`jwt_access_token=${JWT}; Path=/; SameSite=Lax`]);
      expect(JSON.stringify(html.headers['set-cookie'])).not.toContain(SSR_SECRET);
      expect(received.at(-1)?.headers.cookie).toBe(`ssr_sid=${SSR_SECRET}; jwt_access_token=${JWT}; theme=dark`);
      expect(received.at(-1)?.headers.cookie).not.toContain('old-from-cookie');
      expect(received.at(-1)?.headers.cookie).not.toContain('browser-stale');
      expect(received.at(-1)?.headers.cookie).not.toContain(';;');
    } finally {
      await bothHost.close();
    }

    const ssrOnlyHost = await open({ targetHeaders: { cookie: `ssr_sid=${SSR_SECRET};` } });
    try {
      received.length = 0;
      const html = await sendReq(`${ssrOnlyHost.proxyUrl}/dashboard`, { headers: { cookie: 'theme=dark' } });
      expect(html.headers['set-cookie']).toBeUndefined();
      expect(received.at(-1)?.headers.cookie).toBe(`ssr_sid=${SSR_SECRET}; theme=dark`);
      expect(received.at(-1)?.headers.cookie).not.toContain(';;');
    } finally {
      await ssrOnlyHost.close();
    }
  });

  it('I6: never leaks injected cookie values in board endpoints or saved answers', async () => {
    const boardOrigin = `http://127.0.0.1:${host.port}`;
    for (const path of ['/__rb/', '/__rb/config', '/__rb/identity', '/__rb/round', '/__rb/answers']) {
      const reply = await sendReq(`${boardOrigin}${path}`);
      expect(reply.text, path).not.toContain(JWT);
    }

    const saveRes = await fetch(`${boardOrigin}/__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: boardOrigin },
      body: JSON.stringify({
        answers: { 'FX-1': { answer: 'a', note: '', timestamp: '2026-12-02T00:00:00.000Z' } }
      })
    });
    expect(saveRes.status).toBe(200);
    expect(readFileSync(host.answersPath, 'utf8')).not.toContain(JWT);
  });

  it('I7: single-origin --public-url mode emits Set-Cookie on HTML and forwards injected cookies on HTTP and WebSocket upgrades', async () => {
    const publicHost = await open({
      publicUrl: 'https://board.trycloudflare.com',
      injectCookies: [`jwt_access_token=${JWT}`]
    });
    try {
      received.length = 0;
      const html = await sendReq(`http://127.0.0.1:${publicHost.port}/dashboard`, {
        headers: {
          host: 'board.trycloudflare.com',
          cookie: 'jwt_access_token=stale-token; theme=dark'
        }
      });
      expect(html.status).toBe(200);
      expect(html.headers['set-cookie']).toContain(`jwt_access_token=${JWT}; Path=/; SameSite=Lax`);
      expect(received.at(-1)?.headers.cookie).toBe(`jwt_access_token=${JWT}; theme=dark`);

      const upgraded = new Promise<IncomingHttpHeaders>((resolve) => {
        target.once('upgrade', (req, socket) => {
          socket.on('error', () => undefined);
          socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
          resolve(req.headers);
        });
      });
      const wsReq = request(`http://127.0.0.1:${publicHost.port}/hmr`, {
        headers: {
          host: 'board.trycloudflare.com',
          origin: 'https://board.trycloudflare.com',
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          cookie: 'jwt_access_token=stale-token; theme=dark'
        }
      });
      wsReq.on('upgrade', (_res, socket) => {
        socket.on('error', () => undefined);
        socket.destroy();
      });
      wsReq.on('error', () => undefined);
      wsReq.end();
      const wsSeen = await upgraded;
      wsReq.destroy();
      expect(wsSeen.cookie).toBe(`jwt_access_token=${JWT}; theme=dark`);
    } finally {
      await publicHost.close();
    }
  });
});
