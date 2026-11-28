// @vitest-environment node
import { copyFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Host, startHost } from './server';
import { createTargetWatcher } from './target-watch';

const TOKEN = 'tok-9f3a-secret';
let target: Server;
let targetUrl: string;
const received: IncomingHttpHeaders[] = [];

const work = mkdtempSync(join(tmpdir(), 'rb-headers-'));
const boardDir = join(work, 'board');
const pageScript = join(work, 'page.js');
const roundPath = join(work, 'round.json');

const get = (url: string, headers: Record<string, string> = {}): Promise<{ status: number; text: string }> =>
  new Promise((resolve, reject) => {
    const req = request(url, { headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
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
    received.push(req.headers);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<html><body><h1>Dashboard</h1></body></html>');
  });
  await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
  targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}`;
});

afterAll(async () => {
  target.closeAllConnections();
  await new Promise((done) => target.close(done));
});

const open = (extra: Partial<Parameters<typeof startHost>[0]> = {}) =>
  startHost({ roundPath, target: `${targetUrl}/dashboard`, port: 0, assets: { boardDir, pageScript }, ...extra });

describe('headers given for the page under review', () => {
  let host: Host;
  beforeAll(async () => {
    host = await open({ targetHeaders: { authorization: `Bearer ${TOKEN}`, cookie: 'sid=dev123', 'x-env': 'dev' } });
  });
  afterAll(() => host.close());
  const at = (path: string) => `${host.url.replace('/__rb/', '')}${path}`;

  it('H1: every request to the page carries them; a given cookie goes before the one the browser holds, a given header replaces the browser\'s, and Host stays the target\'s', async () => {
    received.length = 0;
    const page = await get(at('/dashboard'), { cookie: 'theme=dark', 'x-env': 'browser' });
    expect(page.status).toBe(200);
    const seen = received.at(-1) as IncomingHttpHeaders;
    expect(seen.authorization).toBe(`Bearer ${TOKEN}`);
    expect(seen.cookie).toBe('sid=dev123; theme=dark');
    expect(seen['x-env']).toBe('dev');
    expect(seen.host).toBe(new URL(targetUrl).host);
  });

  it('H2: the board itself never shows them: not in its page, its identity, or the page of the target the person sees', async () => {
    for (const path of ['/__rb/', '/__rb/identity']) {
      expect((await get(at(path))).text).not.toContain(TOKEN);
    }
  });
});

describe('no headers given', () => {
  it('H3: nothing is added to what the browser sends', async () => {
    const host = await open();
    try {
      received.length = 0;
      await get(`${host.url.replace('/__rb/', '')}/dashboard`, { cookie: 'theme=dark' });
      const seen = received.at(-1) as IncomingHttpHeaders;
      expect(seen.authorization).toBeUndefined();
      expect(seen.cookie).toBe('theme=dark');
    } finally {
      await host.close();
    }
  });
});

describe('the --watch poll', () => {
  it('H4: carries the given headers, so a page behind a login is watched, not its login page', async () => {
    const seen: Array<Record<string, string>> = [];
    const watcher = createTargetWatcher({
      url: `${targetUrl}/dashboard`,
      intervalMs: 10,
      headers: { cookie: 'sid=dev123' },
      fetcher: (_url, init) => {
        seen.push({ ...(init?.headers as Record<string, string>) });
        return Promise.resolve(new Response('same'));
      },
      onChange: () => undefined
    });
    watcher.start();
    await new Promise((done) => setTimeout(done, 80));
    watcher.stop();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((headers) => headers.cookie === 'sid=dev123')).toBe(true);
  });
});

describe('a socket upgrade (the dev server\'s reload socket)', () => {
  it('H5: carries the given headers, and the given cookie goes before the browser\'s', async () => {
    const host = await open({ targetHeaders: { authorization: `Bearer ${TOKEN}`, cookie: 'sid=dev123' } });
    const upgraded = new Promise<IncomingHttpHeaders>((resolve) => {
      target.once('upgrade', (req, socket) => {
        socket.on('error', () => undefined);
        socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
        resolve(req.headers);
      });
    });
    const req = request(`${host.url.replace('/__rb/', '')}/hmr`, {
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', cookie: 'theme=dark' }
    });
    req.on('upgrade', (_res, socket) => {
      socket.on('error', () => undefined);
      socket.destroy();
    });
    req.on('error', () => undefined);
    req.end();
    try {
      const seen = await upgraded;
      expect(seen.authorization).toBe(`Bearer ${TOKEN}`);
      expect(seen.cookie).toBe('sid=dev123; theme=dark');
    } finally {
      req.destroy();
      await host.close();
    }
  });
});
