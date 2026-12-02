// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { isForeign, pathnameOf } from './http-util';
import { type Host, startHost } from './server';

const fixtures = join(import.meta.dirname, 'fixtures');
const TAG = '<script src="/__rb/review-board-page.js"></script>';

type Reply = { status: number; headers: IncomingHttpHeaders; text: string };
const call = (
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const req = request(url, { method: options.method ?? 'GET', headers: options.headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(parts).toString('utf8') })
      );
    });
    req.on('error', reject);
    req.end(options.body);
  });

const rawCall = (
  port: number,
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, method: options.method ?? 'GET', headers: options.headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(parts).toString('utf8') })
      );
    });
    req.on('error', reject);
    req.end(options.body);
  });

const tryRawUpgrade = (port: number, path: string, headers: Record<string, string> = {}): Promise<{ ok: true; echo: string } | { ok: false }> =>
  new Promise((resolve) => {
    const req = request({ hostname: '127.0.0.1', port, path, headers: { connection: 'Upgrade', upgrade: 'websocket', ...headers } });
    req.on('upgrade', (_res, socket) => {
      socket.on('data', (data) => {
        resolve({ ok: true, echo: data.toString() });
        socket.destroy();
      });
      socket.write('ping');
    });
    req.on('response', () => resolve({ ok: false }));
    req.on('error', () => resolve({ ok: false }));
    req.end();
  });

const tryUpgrade = (url: string, headers: Record<string, string> = {}): Promise<{ ok: true; echo: string } | { ok: false }> => {
  const parsed = new URL(url);
  return tryRawUpgrade(Number(parsed.port), `${parsed.pathname}${parsed.search}`, { host: parsed.host, ...headers });
};

let target: Server;
let targetUrl: string;
const targetSeen: { path: string; host?: string; origin?: string }[] = [];
const upgradesClosed: string[] = [];

const work = mkdtempSync(join(tmpdir(), 'rb-tunnel-'));
const boardDir = join(work, 'board');
const pageScript = join(work, 'page.js');
const roundPath = join(work, 'round.json');

beforeAll(async () => {
  target = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    targetSeen.push({ path, host: req.headers.host, origin: req.headers.origin });
    if (path === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'x-frame-options': 'DENY',
        'content-security-policy': "default-src 'self'; frame-ancestors 'none'"
      });
      res.end('<html><body><h1>Root App</h1></body></html>');
    } else if (path === '/page.html') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'x-frame-options': 'SAMEORIGIN',
        'content-security-policy': "default-src 'self'; frame-ancestors 'none'"
      });
      res.end('<html><body><h1>Target</h1></body></html>');
    } else if (path === '/data.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    } else {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
  });
  target.on('upgrade', (req, socket) => {
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
    socket.on('data', (data) => socket.write(Buffer.concat([Buffer.from(`${req.url}:`), data])));
    socket.on('end', () => socket.end());
    socket.on('close', () => upgradesClosed.push(req.url ?? ''));
  });
  await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
  targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}`;

  mkdirSync(boardDir);
  writeFileSync(join(boardDir, 'board.js'), 'window.boardLoaded = true;');
  writeFileSync(join(boardDir, 'board.css'), '.rb-root{}');
  writeFileSync(pageScript, '/* page script */');
  writeFileSync(roundPath, readFileSync(join(fixtures, 'round.json')));
});

afterAll(async () => {
  target.closeAllConnections();
  await new Promise((done) => target.close(done));
  rmSync(work, { recursive: true, force: true });
});

const open = (extra: Partial<Parameters<typeof startHost>[0]> = {}) =>
  startHost({ roundPath, port: 0, assets: { boardDir, pageScript }, ...extra });

describe('isForeign with cross-site framing (PSL tunnel domains)', () => {
  const own = ['http://127.0.0.1:5000', 'http://localhost:5000', 'https://frame.trycloudflare.com'];
  const parents = ['http://127.0.0.1:4747', 'http://localhost:4747', 'https://board.trycloudflare.com'];

  it('allows cross-site framing navigation when Referer origin is in parents', () => {
    expect(
      isForeign(
        { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe', referer: 'https://board.trycloudflare.com/__rb/' },
        own,
        parents
      )
    ).toBe(false);
    expect(
      isForeign(
        { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe', referer: 'https://board.trycloudflare.com/' },
        own,
        parents
      )
    ).toBe(false);
    expect(
      isForeign(
        { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'frame', referer: 'https://board.trycloudflare.com/' },
        own,
        parents
      )
    ).toBe(false);
    expect(
      isForeign(
        { 'sec-fetch-site': 'same-site', 'sec-fetch-dest': 'iframe', referer: 'http://127.0.0.1:4747/__rb/' },
        own,
        parents
      )
    ).toBe(false);
    expect(
      isForeign(
        { 'sec-fetch-site': 'same-site', 'sec-fetch-dest': 'document', referer: 'http://127.0.0.1:4747/__rb/' },
        own,
        parents
      )
    ).toBe(false);
  });

  it('rejects cross-site top-level document and non-framing cross-site/same-site requests even when Referer is a parent', () => {
    expect(
      isForeign(
        { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document', referer: 'https://board.trycloudflare.com/__rb/' },
        own,
        parents
      )
    ).toBe(true);
    for (const site of ['cross-site', 'same-site']) {
      for (const dest of ['empty', 'script', 'image', 'style']) {
        expect(
          isForeign(
            { 'sec-fetch-site': site, 'sec-fetch-dest': dest, referer: 'https://board.trycloudflare.com/__rb/' },
            own,
            parents
          ),
          `${site} + ${dest}`
        ).toBe(true);
      }
      expect(isForeign({ 'sec-fetch-site': site }, own, parents), `${site} without dest`).toBe(true);
    }
  });

  it('rejects cross-site framing when Referer is missing or not in parents, and rejects any foreign Origin', () => {
    expect(
      isForeign({ 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe', referer: 'https://evil.example/' }, own, parents)
    ).toBe(true);
    expect(isForeign({ 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe' }, own, parents)).toBe(true);
    expect(
      isForeign(
        {
          origin: 'https://board.trycloudflare.com',
          'sec-fetch-site': 'cross-site',
          'sec-fetch-dest': 'iframe',
          referer: 'https://board.trycloudflare.com/__rb/'
        },
        own,
        parents
      )
    ).toBe(true);
  });
});

describe('pathnameOf safety against malformed and protocol-relative targets', () => {
  it('returns / for empty, pathname for origin-form, and null for malformed or host-like targets', () => {
    expect(pathnameOf(undefined)).toBe('/');
    expect(pathnameOf('')).toBe('/');
    expect(pathnameOf('/__rb/config?x=1')).toBe('/__rb/config');
    expect(pathnameOf('//a:b/c')).toBeNull();
    expect(pathnameOf('//__rb/answers')).toBeNull();
    expect(pathnameOf('/\\evil.example/x')).toBeNull();
    expect(pathnameOf('http://evil.example/x')).toBeNull();
    expect(pathnameOf('*')).toBeNull();
  });
});

describe('public origin option validation in startHost', () => {
  it.each([
    ['not-a-url', 'not a valid URL'],
    ['ftp://board.example.com', 'http or https'],
    ['https://board.example.com/sub', 'path'],
    ['https://board.example.com/__rb/', 'path'],
    ['https://board.example.com/?a=1', 'query'],
    ['https://board.example.com/?', 'query'],
    ['https://board.example.com/#top', 'hash'],
    ['https://board.example.com/#', 'hash'],
    ['https://user:pass@board.example.com', 'credentials'],
    ['https://:@board.example.com', 'credentials'],
    ['HTTPS://:@board.example.com', 'credentials'],
    ['https://*', 'hostname|valid URL'],
    ['https://*.trycloudflare.com', 'hostname'],
    ['https://a;b.com', 'hostname'],
    ['https://a,b.com', 'hostname'],
    ['https://board.example.com\r\n', 'control'],
    ['https://board.example.com\n', 'control'],
    ['https://board.example.com\t', 'control'],
    ['', 'origin']
  ])('refuses invalid publicUrl %j (%s)', async (bad, reason) => {
    await expect(open({ publicUrl: bad })).rejects.toThrow(new RegExp(reason, 'i'));
  });

  it('refuses publicFrameUrl without publicUrl, without target, with inject: false, or equal to publicUrl', async () => {
    await expect(open({ target: `${targetUrl}/page.html`, publicFrameUrl: 'https://frame.trycloudflare.com' })).rejects.toThrow(
      /public/i
    );
    await expect(
      open({ publicUrl: 'https://board.trycloudflare.com', publicFrameUrl: 'https://frame.trycloudflare.com' })
    ).rejects.toThrow(/target/i);
    await expect(
      open({
        target: `${targetUrl}/page.html`,
        inject: false,
        publicUrl: 'https://board.trycloudflare.com',
        publicFrameUrl: 'https://frame.trycloudflare.com'
      })
    ).rejects.toThrow(/inject|proxy/i);
    await expect(
      open({
        target: `${targetUrl}/page.html`,
        publicUrl: 'https://Board.TryCloudflare.COM:443/',
        publicFrameUrl: 'https://board.trycloudflare.com'
      })
    ).rejects.toThrow(/single-origin/i);
  });
});

describe('Mode A — standalone and --no-inject with publicUrl', () => {
  it('standalone accepts public Host & Origin over plain HTTP on 127.0.0.1 and keeps NO_FRAMING', async () => {
    const host = await open({ publicUrl: 'https://Board.TryCloudflare.COM/' });
    try {
      expect(host.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/__rb\/$/);
      expect(host.publicUrl).toBe('https://board.trycloudflare.com/__rb/');
      expect(host.proxyUrl).toBeUndefined();
      expect(host.publicFrameUrl).toBeUndefined();
      const base = host.url.replace('/__rb/', '');

      const page = await call(`${base}/__rb/`, { headers: { host: 'board.trycloudflare.com' } });
      expect(page.status).toBe(200);
      expect(page.text).toContain('<meta name="referrer" content="strict-origin-when-cross-origin">');
      expect(page.headers['x-frame-options']).toBe('DENY');
      expect(page.headers['content-security-policy']).toBe("frame-ancestors 'none'");

      const withDefaultPort = await call(`${base}/__rb/config`, { headers: { host: 'board.trycloudflare.com:443' } });
      expect(withDefaultPort.status).toBe(200);
      expect(JSON.parse(withDefaultPort.text)).toMatchObject({ mode: 'standalone', frame: '' });

      expect((await call(`${base}/`, { headers: { host: 'board.trycloudflare.com' } })).headers.location).toBe('/__rb/');
      expect((await call(`${base}/__rb/config`, { headers: { host: 'evil.example' } })).status).toBe(403);
      expect((await call(`${base}/__rb/config`, { headers: { host: 'board.trycloudflare.com:80' } })).status).toBe(403);

      const okPost = await call(`${base}/__rb/answers`, {
        method: 'POST',
        headers: {
          host: 'board.trycloudflare.com',
          origin: 'https://board.trycloudflare.com',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ answers: {} })
      });
      expect(okPost.status).toBe(200);

      const okProbe = await call(`${base}/__rb/probe`, {
        method: 'POST',
        headers: {
          host: 'board.trycloudflare.com',
          origin: 'https://board.trycloudflare.com',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ checked: 0, unmatched: [] })
      });
      expect(okProbe.status).toBe(200);

      const wrongScheme = await call(`${base}/__rb/answers`, {
        method: 'POST',
        headers: {
          host: 'board.trycloudflare.com',
          origin: 'http://board.trycloudflare.com',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ answers: {} })
      });
      const evilOrigin = await call(`${base}/__rb/answers`, {
        method: 'POST',
        headers: {
          host: 'board.trycloudflare.com',
          origin: 'https://evil.example',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ answers: {} })
      });
      const emptyOrigin = await call(`${base}/__rb/answers`, {
        method: 'POST',
        headers: { host: 'board.trycloudflare.com', origin: '', 'content-type': 'application/json' },
        body: JSON.stringify({ answers: {} })
      });
      const crossSiteNoOrigin = await call(`${base}/__rb/answers`, {
        method: 'POST',
        headers: { host: 'board.trycloudflare.com', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
        body: JSON.stringify({ answers: {} })
      });
      const probeWrongType = await call(`${base}/__rb/probe`, {
        method: 'POST',
        headers: { host: 'board.trycloudflare.com', origin: 'https://board.trycloudflare.com', 'content-type': 'text/plain' },
        body: '{"checked":0,"unmatched":[]}'
      });
      const probeCrossSite = await call(`${base}/__rb/probe`, {
        method: 'POST',
        headers: { host: 'board.trycloudflare.com', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
        body: '{"checked":0,"unmatched":[]}'
      });
      expect([wrongScheme.status, evilOrigin.status, emptyOrigin.status, crossSiteNoOrigin.status, probeCrossSite.status]).toEqual([
        403, 403, 403, 403, 403
      ]);
      expect(probeWrongType.status).toBe(415);
      expect((await rawCall(host.port, '//a:b/c', { headers: { host: 'board.trycloudflare.com' } })).status).toBe(400);
      expect((await rawCall(host.port, '//__rb/answers', { headers: { host: 'board.trycloudflare.com' } })).status).toBe(400);
    } finally {
      await host.close();
    }
  });

  it('--no-inject with publicUrl frames target directly and proxies nothing', async () => {
    const host = await open({
      target: `${targetUrl}/page.html`,
      inject: false,
      publicUrl: 'https://board.trycloudflare.com'
    });
    try {
      expect(host.proxyUrl).toBeUndefined();
      expect(host.publicUrl).toBe('https://board.trycloudflare.com/__rb/');
      const base = host.url.replace('/__rb/', '');
      const cfg = await call(`${base}/__rb/config`, { headers: { host: 'board.trycloudflare.com' } });
      expect(cfg.status).toBe(200);
      expect(JSON.parse(cfg.text)).toMatchObject({ mode: 'frame', frame: `${targetUrl}/page.html` });
      expect((await call(`${base}/page.html`, { headers: { host: 'board.trycloudflare.com' } })).status).toBe(404);
    } finally {
      await host.close();
    }
  });
});

describe('Mode B — single-tunnel single-origin mode (target + inject + publicUrl, no publicFrameUrl)', () => {
  let host: Host;
  const publicOrigin = 'https://board.trycloudflare.com';
  const publicHost = 'board.trycloudflare.com';
  const base = () => host.url.replace('/__rb/', '');

  beforeAll(async () => {
    host = await open({ target: `${targetUrl}/?tab=1#top`, publicUrl: `${publicOrigin}/` });
  });
  afterAll(() => host.close());

  it('starts no separate proxy port and gives a relative config.frame so local and public URLs both work', async () => {
    expect(host.proxyUrl).toBeUndefined();
    expect(host.publicUrl).toBe(`${publicOrigin}/__rb/`);
    expect(host.publicFrameUrl).toBeUndefined();
    const cfg = JSON.parse((await call(`${base()}/__rb/config`, { headers: { host: publicHost } })).text);
    expect(cfg).toMatchObject({ mode: 'inject', frame: '/?tab=1#top', pageScript: true });
  });

  it('routes /__rb -> 301 /__rb/, /__rb/* -> board with NO_FRAMING, /__rb/review-board-page.js without NO_FRAMING, and / + app paths -> proxied target', async () => {
    expect((await call(`${base()}/__rb`, { headers: { host: publicHost } })).headers.location).toBe('/__rb/');

    const board = await call(`${base()}/__rb/`, { headers: { host: publicHost } });
    expect(board.status).toBe(200);
    expect(board.headers['x-frame-options']).toBe('DENY');
    expect(board.headers['content-security-policy']).toBe("frame-ancestors 'none'");

    const script = await call(`${base()}/__rb/review-board-page.js`, { headers: { host: publicHost } });
    expect(script.status).toBe(200);
    expect(script.headers['content-type']).toContain('text/javascript');
    expect(script.headers['x-frame-options']).toBeUndefined();
    expect(script.headers['content-security-policy']).toBeUndefined();
    expect(script.text).toBe('/* page script */');

    // Root `/` MUST proxy to target (not 302 to /__rb/) so an iframe loading `/` works
    const root = await call(`${base()}/`, {
      headers: { host: publicHost, 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'iframe' }
    });
    expect(root.status).toBe(200);
    expect(root.text).toBe(`<html><body><h1>Root App</h1>${TAG}</body></html>`);
    expect(root.headers['x-frame-options']).toBeUndefined();
    expect(root.headers['content-security-policy']).toBe("default-src 'self'; frame-ancestors 'self'");
    expect(root.headers['content-security-policy']).not.toContain('127.0.0.1');

    const ansOk = await call(`${base()}/__rb/answers`, {
      method: 'POST',
      headers: { host: publicHost, origin: publicOrigin, 'content-type': 'application/json' },
      body: '{"answers":{}}'
    });
    const probeOk = await call(`${base()}/__rb/probe`, {
      method: 'POST',
      headers: { host: publicHost, origin: publicOrigin, 'content-type': 'application/json' },
      body: '{"checked":1,"unmatched":[]}'
    });
    const ansEmptyOrigin = await call(`${base()}/__rb/answers`, {
      method: 'POST',
      headers: { host: publicHost, origin: '', 'content-type': 'application/json' },
      body: '{"answers":{}}'
    });
    expect([ansOk.status, probeOk.status, ansEmptyOrigin.status]).toEqual([200, 200, 403]);
    expect((await rawCall(host.port, '//a:b/c', { headers: { host: publicHost } })).status).toBe(400);

    const data = await call(`${base()}/data.json`, { headers: { host: publicHost, 'sec-fetch-site': 'same-origin' } });
    expect(data.status).toBe(200);
    expect(data.text).toBe('{"ok":true}');
  });

  it('rejects foreign Host, foreign Origin, and cross-site requests on proxied paths', async () => {
    targetSeen.length = 0;
    expect((await call(`${base()}/page.html`, { headers: { host: 'evil.example' } })).status).toBe(403);
    expect(
      (await call(`${base()}/data.json`, { headers: { host: publicHost, origin: 'https://evil.example' } })).status
    ).toBe(403);
    expect(
      (
        await call(`${base()}/data.json`, {
          headers: { host: publicHost, 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'empty' }
        })
      ).status
    ).toBe(403);
    expect(
      (
        await call(`${base()}/page.html`, {
          headers: {
            host: publicHost,
            'sec-fetch-site': 'cross-site',
            'sec-fetch-dest': 'iframe',
            referer: 'https://evil.example/'
          }
        })
      ).status
    ).toBe(403);
    expect(targetSeen).toEqual([]);
  });

  it('proxies WebSocket upgrades on the board port for local and public origins, rejects foreign upgrades, and closes sockets on host.close()', async () => {
    upgradesClosed.length = 0;
    const pub = await tryUpgrade(`${base()}/ws`, { host: publicHost, origin: publicOrigin });
    expect(pub).toEqual({ ok: true, echo: '/ws:ping' });

    const local = await tryUpgrade(`${base()}/ws`, { origin: `http://127.0.0.1:${host.port}` });
    expect(local).toEqual({ ok: true, echo: '/ws:ping' });

    const badHost = await tryUpgrade(`${base()}/ws`, { host: 'evil.example' });
    const badOrigin = await tryUpgrade(`${base()}/ws`, { host: publicHost, origin: 'https://evil.example' });
    const badRbPath = await tryUpgrade(`${base()}/__rb/watch`, { host: publicHost, origin: publicOrigin });
    const badMalformed = await tryRawUpgrade(host.port, '//a:b/c', { host: publicHost, origin: publicOrigin });
    expect([badHost.ok, badOrigin.ok, badRbPath.ok, badMalformed.ok]).toEqual([false, false, false, false]);

    // Hold a WebSocket open and verify host.close() tears it down
    const temp = await open({ target: `${targetUrl}/`, publicUrl: publicOrigin });
    const tempBase = temp.url.replace('/__rb/', '');
    upgradesClosed.length = 0;
    const socket = await new Promise<import('node:net').Socket>((resolve, reject) => {
      const req = request(`${tempBase}/ws-hold`, {
        headers: { connection: 'Upgrade', upgrade: 'websocket', host: publicHost, origin: publicOrigin }
      });
      req.on('upgrade', (_res, sock) => resolve(sock));
      req.on('error', reject);
      req.end();
    });
    socket.on('error', () => undefined);
    await temp.close();
    for (let i = 0; i < 40 && !upgradesClosed.includes('/ws-hold'); i += 1) {
      await new Promise((done) => setTimeout(done, 25));
    }
    expect(upgradesClosed).toContain('/ws-hold');
  });
});

describe('Mode C — dual-tunnel two-origin mode (target + inject + publicUrl + publicFrameUrl)', () => {
  let host: Host;
  const boardPublic = 'https://board.trycloudflare.com';
  const framePublic = 'https://frame.trycloudflare.com';
  const boardHost = 'board.trycloudflare.com';
  const frameHost = 'frame.trycloudflare.com';
  const boardBase = () => host.url.replace('/__rb/', '');
  const proxyBase = () => host.proxyUrl as string;

  beforeAll(async () => {
    host = await open({
      target: `${targetUrl}/page.html?x=1#section`,
      publicUrl: boardPublic,
      publicFrameUrl: framePublic
    });
  });
  afterAll(() => host.close());

  it('keeps a separate proxy server and points config.frame at publicFrameUrl', async () => {
    expect(host.proxyUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(new URL(host.proxyUrl ?? '').port).not.toBe(String(host.port));
    expect(host.publicUrl).toBe(`${boardPublic}/__rb/`);
    expect(host.publicFrameUrl).toBe(framePublic);

    const cfgPublic = JSON.parse((await call(`${boardBase()}/__rb/config`, { headers: { host: boardHost } })).text);
    expect(cfgPublic).toMatchObject({ mode: 'inject', frame: `${framePublic}/page.html?x=1#section`, pageScript: true });

    const cfgLocal = JSON.parse((await call(`${boardBase()}/__rb/config`)).text);
    expect(cfgLocal).toMatchObject({ mode: 'inject', frame: `${proxyBase()}/page.html?x=1#section`, pageScript: true });
  });

  it('preserves PR #4 two-origin isolation: board refuses frame host/origin and proxies nothing', async () => {
    expect((await call(`${boardBase()}/__rb/config`, { headers: { host: frameHost } })).status).toBe(403);
    expect((await call(`${boardBase()}/page.html`, { headers: { host: boardHost } })).status).toBe(404);
    expect((await call(`${boardBase()}/`, { headers: { host: boardHost } })).headers.location).toBe('/__rb/');

    for (const forbiddenOrigin of [framePublic, proxyBase(), 'https://evil.example']) {
      const ans = await call(`${boardBase()}/__rb/answers`, {
        method: 'POST',
        headers: { host: boardHost, origin: forbiddenOrigin, 'content-type': 'application/json' },
        body: '{"answers":{}}'
      });
      const prb = await call(`${boardBase()}/__rb/probe`, {
        method: 'POST',
        headers: { host: boardHost, origin: forbiddenOrigin, 'content-type': 'application/json' },
        body: '{"checked":0,"unmatched":[]}'
      });
      expect([ans.status, prb.status], forbiddenOrigin).toEqual([403, 403]);
    }

    const okAns = await call(`${boardBase()}/__rb/answers`, {
      method: 'POST',
      headers: { host: boardHost, origin: boardPublic, 'content-type': 'application/json' },
      body: '{"answers":{}}'
    });
    expect(okAns.status).toBe(200);
  });

  it('proxy accepts publicFrameUrl host, allows cross-site iframe from boardPublic, sets CSP frame-ancestors, and blocks non-framing / foreign requests', async () => {
    // Rejects board host and foreign host on proxy
    expect((await call(`${proxyBase()}/page.html`, { headers: { host: boardHost } })).status).toBe(403);
    expect((await call(`${proxyBase()}/page.html`, { headers: { host: 'evil.example' } })).status).toBe(403);

    // Page script served under frameHost
    const script = await call(`${proxyBase()}/__rb/review-board-page.js`, { headers: { host: frameHost } });
    expect(script.status).toBe(200);
    expect(script.text).toBe('/* page script */');

    // Cross-site iframe navigation from boardPublic (PSL: *.trycloudflare.com -> cross-site)
    const framed = await call(`${proxyBase()}/page.html`, {
      headers: {
        host: frameHost,
        'sec-fetch-site': 'cross-site',
        'sec-fetch-dest': 'iframe',
        referer: `${boardPublic}/__rb/`
      }
    });
    expect(framed.status).toBe(200);
    expect(framed.text).toBe(`<html><body><h1>Target</h1>${TAG}</body></html>`);
    expect(framed.headers['x-frame-options']).toBeUndefined();
    expect(framed.headers['content-security-policy']).toBe(
      `default-src 'self'; frame-ancestors http://127.0.0.1:${host.port} http://localhost:${host.port} ${boardPublic}`
    );

    // Non-framing cross-site from boardPublic MUST still be rejected
    const fetched = await call(`${proxyBase()}/data.json`, {
      headers: {
        host: frameHost,
        'sec-fetch-site': 'cross-site',
        'sec-fetch-dest': 'empty',
        referer: `${boardPublic}/__rb/`
      }
    });
    const scripted = await call(`${proxyBase()}/data.json`, {
      headers: {
        host: frameHost,
        'sec-fetch-site': 'cross-site',
        'sec-fetch-dest': 'script',
        referer: `${boardPublic}/__rb/`
      }
    });
    const evilFrame = await call(`${proxyBase()}/page.html`, {
      headers: {
        host: frameHost,
        'sec-fetch-site': 'cross-site',
        'sec-fetch-dest': 'iframe',
        referer: 'https://evil.example/'
      }
    });
    const noReferer = await call(`${proxyBase()}/page.html`, {
      headers: { host: frameHost, 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe' }
    });
    expect([fetched.status, scripted.status, evilFrame.status, noReferer.status]).toEqual([403, 403, 403, 403]);

    // Same-origin subresource and WebSocket from framePublic work; from boardPublic/evil rejected
    const sub = await call(`${proxyBase()}/data.json`, {
      headers: { host: frameHost, origin: framePublic, 'sec-fetch-site': 'same-origin' }
    });
    expect(sub.status).toBe(200);

    const wsOk = await tryUpgrade(`${proxyBase()}/ws`, { host: frameHost, origin: framePublic });
    const wsBoard = await tryUpgrade(`${proxyBase()}/ws`, { host: frameHost, origin: boardPublic });
    const wsEvil = await tryUpgrade(`${proxyBase()}/ws`, { host: frameHost, origin: 'https://evil.example' });
    const proxyPort = Number(new URL(proxyBase()).port);
    const proxyMalformedHttp = await rawCall(proxyPort, '//a:b/c', { headers: { host: frameHost } });
    const proxyMalformedWs = await tryRawUpgrade(proxyPort, '//a:b/c', { host: frameHost, origin: framePublic });
    expect(wsOk).toEqual({ ok: true, echo: '/ws:ping' });
    expect([wsBoard.ok, wsEvil.ok, proxyMalformedWs.ok]).toEqual([false, false, false]);
    expect(proxyMalformedHttp.status).toBe(400);
  });
});

describe('default local mode stays unchanged', () => {
  it('uses two local origins, sets no publicUrl/publicFrameUrl, and refuses non-loopback hosts', async () => {
    const host = await open({ target: `${targetUrl}/page.html` });
    try {
      expect(host.publicUrl).toBeUndefined();
      expect(host.publicFrameUrl).toBeUndefined();
      expect(host.proxyUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      expect(new URL(host.proxyUrl ?? '').port).not.toBe(String(host.port));
      const base = host.url.replace('/__rb/', '');
      expect((await call(`${base}/__rb/config`, { headers: { host: 'board.trycloudflare.com' } })).status).toBe(403);
    } finally {
      await host.close();
    }
  });
});
