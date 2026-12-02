// @vitest-environment node
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from '@playwright/test';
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

const SPA_GUARD_JS = `
(function () {
  var ok = document.cookie.split(';').some(function (part) {
    return part.trim() === 'jwt_access_token=${JWT}';
  });
  if (!ok) {
    window.location.replace('/login');
    return;
  }
  window.addEventListener('DOMContentLoaded', function () {
    document.getElementById('status').textContent = 'Authenticated SPA';
    document.getElementById('seen-cookie').textContent = document.cookie;
    fetch('/api/me')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        document.getElementById('api-cookie').textContent = data.cookie || '';
      });
  });
})();
`;

const BOARD_STUB_JS = `
fetch('/__rb/config')
  .then((r) => r.json())
  .then((cfg) => {
    const iframe = document.createElement('iframe');
    iframe.title = 'Page under review';
    iframe.src = cfg.frame;
    document.getElementById('rb-app').appendChild(iframe);
  });
`;

beforeAll(async () => {
  mkdirSync(boardDir);
  writeFileSync(join(boardDir, 'board.js'), BOARD_STUB_JS);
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
    if (path === '/spa-guard.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      return res.end(SPA_GUARD_JS);
    }
    if (path === '/spa') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'self'; script-src 'self'"
      });
      return res.end(
        '<!doctype html><html><head><script src="/spa-guard.js"></script></head>' +
          '<body><h1 id="status">Loading...</h1><div id="seen-cookie"></div><div id="api-cookie"></div></body></html>'
      );
    }
    if (path === '/login') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end('<!doctype html><html><body><h1 id="status">Login Page</h1></body></html>');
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

type ExtendedHostOptions = HostOptions & { injectCookies?: string[] };

const open = (extra: Partial<ExtendedHostOptions> = {}, path = '/dashboard') =>
  startHost({
    roundPath,
    target: `${targetUrl}${path}`,
    port: 0,
    assets: { boardDir, pageScript },
    ...extra
  } as HostOptions);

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

  it('I3: forwards injected cookies upstream on HTTP requests, WebSocket upgrades, and --watch polls without duplicating already-echoed pairs', async () => {
    received.length = 0;
    await sendReq(at('/dashboard'), { headers: { cookie: 'browser_pref=1' } });
    expect(received.at(-1)?.headers.cookie).toBe(`jwt_access_token=${JWT}; theme=dark; browser_pref=1`);

    received.length = 0;
    await sendReq(at('/api/me'), { headers: { cookie: `jwt_access_token=${JWT}; browser_pref=1` } });
    expect(received.at(-1)?.headers.cookie).toBe(`jwt_access_token=${JWT}; theme=dark; browser_pref=1`);

    // WebSocket upgrade forwarding
    const upgraded = new Promise<IncomingHttpHeaders>((resolve) => {
      target.once('upgrade', (req, socket) => {
        socket.on('error', () => undefined);
        socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
        resolve(req.headers);
      });
    });
    const wsReq = request(at('/hmr'), {
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', cookie: 'browser_pref=1' }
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

  it('I4: works alongside --cookie without leaking --cookie into Set-Cookie, and plain --cookie alone never emits Set-Cookie', async () => {
    const bothHost = await open({
      targetHeaders: { cookie: `ssr_sid=${SSR_SECRET}` },
      injectCookies: [`jwt_access_token=${JWT}`]
    });
    try {
      received.length = 0;
      const html = await sendReq(`${bothHost.proxyUrl}/dashboard`);
      expect(html.headers['set-cookie']).toEqual([`jwt_access_token=${JWT}; Path=/; SameSite=Lax`]);
      expect(JSON.stringify(html.headers['set-cookie'])).not.toContain(SSR_SECRET);
      expect(received.at(-1)?.headers.cookie).toBe(`ssr_sid=${SSR_SECRET}; jwt_access_token=${JWT}`);
    } finally {
      await bothHost.close();
    }

    const ssrOnlyHost = await open({ targetHeaders: { cookie: `ssr_sid=${SSR_SECRET}` } });
    try {
      received.length = 0;
      const html = await sendReq(`${ssrOnlyHost.proxyUrl}/dashboard`);
      expect(html.headers['set-cookie']).toBeUndefined();
      expect(received.at(-1)?.headers.cookie).toBe(`ssr_sid=${SSR_SECRET}`);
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

  it(
    'I7: in a real headless Chromium browser under strict CSP, an SPA framed inside the board sees document.cookie in <head>, stays on /spa, and sends the cookie on fetch(/api/me); plain --cookie redirects to /login',
    async () => {
      const browser = await chromium.launch({ headless: true });
      const spaInjectHost = await open({ injectCookies: [`jwt_access_token=${JWT}`] }, '/spa');
      const spaCookieOnlyHost = await open({ targetHeaders: { cookie: `jwt_access_token=${JWT}` } }, '/spa');
      try {
        // Case A: with --inject-cookie -> SPA stays authenticated and sees document.cookie in <head>
        const ctxA = await browser.newContext();
        const pageA = await ctxA.newPage();
        await pageA.goto(spaInjectHost.url, { waitUntil: 'domcontentloaded' });
        const frameA = pageA.frameLocator('iframe[title="Page under review"]');
        await frameA.locator('#status').filter({ hasNotText: 'Loading...' }).waitFor({ timeout: 8000 });
        expect(await frameA.locator('#status').textContent()).toBe('Authenticated SPA');
        const seenCookie = await frameA.locator('#seen-cookie').textContent();
        expect(seenCookie).toContain(`jwt_access_token=${JWT}`);
        await frameA.locator('#api-cookie').filter({ hasText: 'jwt_access_token=' }).waitFor({ timeout: 5000 });
        const apiCookie = await frameA.locator('#api-cookie').textContent();
        expect(apiCookie).toContain(`jwt_access_token=${JWT}`);
        await ctxA.close();

        // Case B: with plain --cookie only -> browser does NOT receive Set-Cookie, so SPA redirects to /login
        const ctxB = await browser.newContext();
        const pageB = await ctxB.newPage();
        await pageB.goto(spaCookieOnlyHost.url, { waitUntil: 'domcontentloaded' });
        const frameB = pageB.frameLocator('iframe[title="Page under review"]');
        await frameB.locator('#status').filter({ hasNotText: 'Loading...' }).waitFor({ timeout: 8000 });
        expect(await frameB.locator('#status').textContent()).toBe('Login Page');
        await ctxB.close();
      } finally {
        await browser.close();
        await Promise.all([spaInjectHost.close(), spaCookieOnlyHost.close()]);
      }
    },
    20_000
  );
});
