// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { type Host, startHost } from './server';

const fixtures = join(import.meta.dirname, 'fixtures');
const work = mkdtempSync(join(tmpdir(), 'rb-watch-'));
const boardDir = join(work, 'board');
const roundPath = join(work, 'round.json');
const EVERY = 40;

let target: Server;
let targetUrl: string;
let html = '<html><body><h1>v1</h1></body></html>';
let status = 200;
let etag: string | undefined;
let asked = 0;

beforeAll(async () => {
  target = createServer((req, res) => {
    if (req.url?.startsWith('/page.html')) {
      asked += 1;
      if (etag && req.headers['if-none-match'] === etag) {
        res.writeHead(304);
        return void res.end();
      }
      res.writeHead(status, { 'content-type': 'text/html', ...(etag ? { etag } : {}) });
      return void res.end(html);
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((done) => {
    target.listen(0, '127.0.0.1', done);
  });
  targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}`;
  mkdirSync(boardDir);
  writeFileSync(join(boardDir, 'board.js'), '');
  writeFileSync(join(boardDir, 'board.css'), '');
  writeFileSync(roundPath, readFileSync(join(fixtures, 'round.json')));
});

afterAll(async () => {
  target.closeAllConnections();
  await new Promise((done) => {
    target.close(done);
  });
});

const hosts: Host[] = [];
const streams: { close: () => void }[] = [];

afterEach(async () => {
  html = '<html><body><h1>v1</h1></body></html>';
  status = 200;
  etag = undefined;
  streams.splice(0).forEach((stream) => stream.close());
  await Promise.all(hosts.splice(0).map((host) => host.close()));
});

const open = async (extra: Partial<Parameters<typeof startHost>[0]> = {}) => {
  asked = 0;
  const host = await startHost({
    roundPath,
    target: `${targetUrl}/page.html`,
    port: 0,
    assets: { boardDir, pageScript: null },
    ...extra
  });
  hosts.push(host);
  return host;
};
const base = (host: Host) => host.url.replace('/__rb/', '');

/** Opens the event stream like the board does (an EventSource): the revisions it hears, in order. */
function listen(host: Host, headers: Record<string, string> = {}) {
  const revisions: number[] = [];
  const state = { status: 0, type: '', ended: false };
  const req = request(`${base(host)}/__rb/watch`, { headers }, (res: IncomingMessage) => {
    state.status = res.statusCode ?? 0;
    state.type = String(res.headers['content-type']);
    let buffer = '';
    res.on('data', (part: Buffer) => {
      buffer += part.toString('utf8');
      for (let at = buffer.indexOf('\n\n'); at >= 0; at = buffer.indexOf('\n\n')) {
        const event = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        const data = /^data: (.*)$/m.exec(event)?.[1];
        if (data) {
          revisions.push((JSON.parse(data) as { revision: number }).revision);
        }
      }
    });
    // The host may drop the socket right after the last chunk: a closed response is an ended stream too
    res.on('end', () => {
      state.ended = true;
    });
    res.on('close', () => {
      state.ended = true;
    });
  });
  req.on('error', () => undefined);
  req.end();
  const stream = { revisions, state, close: () => req.destroy() };
  streams.push(stream);
  return stream;
}

const until = async (ok: () => boolean, ms = 3000) => {
  for (let waited = 0; !ok() && waited < ms; waited += 10) {
    await sleep(10);
  }
  return ok();
};

const get = (url: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = request(url, { headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });

describe('off by default', () => {
  it('says watch: false in the config, has no event stream and never asks the target', async () => {
    const host = await open();
    const config = JSON.parse((await get(`${base(host)}/__rb/config`)).text) as { watch: boolean };
    expect(config.watch).toBe(false);
    expect((await get(`${base(host)}/__rb/watch`)).status).toBe(404);
    asked = 0;
    await sleep(EVERY * 5);
    expect(asked).toBe(0);
  });

  it('with watch: false given, the same', async () => {
    const host = await open({ watch: false, watchEveryMs: EVERY });
    expect(JSON.parse((await get(`${base(host)}/__rb/config`)).text)).toMatchObject({ watch: false });
    expect((await get(`${base(host)}/__rb/watch`)).status).toBe(404);
  });
});

describe('with watch', () => {
  it('says watch: true in the config and serves the event stream, whose first event is the current revision', async () => {
    const host = await open({ watch: true, watchEveryMs: EVERY });
    expect(JSON.parse((await get(`${base(host)}/__rb/config`)).text)).toMatchObject({ watch: true });
    const stream = listen(host);
    expect(await until(() => stream.revisions.length > 0)).toBe(true);
    expect(stream.state.status).toBe(200);
    expect(stream.state.type).toContain('text/event-stream');
    expect(stream.revisions).toEqual([0]);
  });

  it('asks the target only while a board listens', async () => {
    const host = await open({ watch: true, watchEveryMs: EVERY });
    asked = 0;
    await sleep(EVERY * 5);
    expect(asked).toBe(0);
    const stream = listen(host);
    expect(await until(() => asked >= 3)).toBe(true);
    stream.close();
    await sleep(EVERY * 3);
    const stopped = asked;
    await sleep(EVERY * 6);
    expect(asked).toBe(stopped);
  });

  it('sends nothing more while the page does not change', async () => {
    const host = await open({ watch: true, watchEveryMs: EVERY });
    const stream = listen(host);
    await until(() => asked >= 6);
    expect(stream.revisions).toEqual([0]);
  });

  it('sends the next revision when the page changes (no validator: a content hash), once', async () => {
    const host = await open({ watch: true, watchEveryMs: EVERY });
    const stream = listen(host);
    await until(() => asked >= 2);
    html = '<html><body><h1>v2</h1></body></html>';
    expect(await until(() => stream.revisions.length === 2)).toBe(true);
    expect(stream.revisions).toEqual([0, 1]);
    await sleep(EVERY * 6);
    expect(stream.revisions).toEqual([0, 1]);
  });

  it('sends the next revision when the ETag changes, and asks conditionally while it does not', async () => {
    etag = '"a"';
    const host = await open({ watch: true, watchEveryMs: EVERY });
    const stream = listen(host);
    await until(() => asked >= 4);
    expect(stream.revisions).toEqual([0]);
    etag = '"b"';
    html = '<html><body><h1>v2</h1></body></html>';
    expect(await until(() => stream.revisions.length === 2)).toBe(true);
  });

  it('ignores a poll that fails: a target that answers 500 for a while and comes back unchanged says nothing', async () => {
    const host = await open({ watch: true, watchEveryMs: EVERY });
    const stream = listen(host);
    await until(() => asked >= 2);
    status = 500;
    const before = asked;
    await until(() => asked >= before + 3);
    status = 200;
    const after = asked;
    await until(() => asked >= after + 3);
    expect(stream.revisions).toEqual([0]);
  });

  it('tells a board that connects later the revision it is at, so it can see a change it missed', async () => {
    const host = await open({ watch: true, watchEveryMs: EVERY });
    const first = listen(host);
    await until(() => asked >= 2);
    html = '<html><body><h1>v2</h1></body></html>';
    await until(() => first.revisions.length === 2);
    const second = listen(host);
    expect(await until(() => second.revisions.length > 0)).toBe(true);
    expect(second.revisions).toEqual([1]);
  });

  it('refuses a request whose Host is not the loopback address', async () => {
    const host = await open({ watch: true, watchEveryMs: EVERY });
    const foreign = await get(`${base(host)}/__rb/watch`, { host: 'evil.example' });
    expect(foreign.status).toBe(403);
  });

  it('ends the event streams and stops asking when the host closes', async () => {
    const host = await open({ watch: true, watchEveryMs: EVERY });
    const stream = listen(host);
    await until(() => asked >= 2);
    await host.close();
    hosts.pop();
    expect(await until(() => stream.state.ended)).toBe(true);
    const stopped = asked;
    await sleep(EVERY * 6);
    expect(asked).toBe(stopped);
  });

  it('asks once a second when no interval is given', async () => {
    const host = await open({ watch: true });
    listen(host);
    asked = 0;
    await sleep(2300);
    expect(asked).toBeGreaterThanOrEqual(2);
    expect(asked).toBeLessThanOrEqual(4);
    expect(host.url).toContain('/__rb/');
  });
});
