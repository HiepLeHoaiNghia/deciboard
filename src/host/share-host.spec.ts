// living-docs-exempt — spec only; docs/sharing.md is updated in P7.
// living-docs-exempt — spec only; docs/sharing.md is updated in P7.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createShareStore, type ShareStore } from '../share/share-store';
import { type Host, startHost } from './server';

const fixtures = join(import.meta.dirname, 'fixtures');
const PUBLIC = 'https://decide.example.com';

type Reply = { status: number; headers: IncomingHttpHeaders; text: string };
const call = (host: Host, path: string, options: { as?: 'owner' | 'public'; method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const headers: Record<string, string> = { host: options.as === 'public' ? 'decide.example.com' : `127.0.0.1:${host.port}`, ...options.headers };
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    const req = request({ hostname: '127.0.0.1', port: host.port, path, method: options.method ?? 'GET', headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(parts).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(options.body === undefined ? undefined : JSON.stringify(options.body));
  });

let target: Server;
let targetUrl: string;
const cookiesSeenByTarget: (string | undefined)[] = [];
const work = mkdtempSync(join(tmpdir(), 'rb-share-host-'));
const boardDir = join(work, 'board');
const pageScript = join(work, 'page.js');
const roundPath = join(work, 'round.json');
let store: ShareStore;
const hosts: Host[] = [];

beforeAll(async () => {
  target = createServer((req, res) => {
    cookiesSeenByTarget.push(req.headers.cookie);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<html><body><h1>Target</h1></body></html>');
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

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((host) => host.close()));
});

const open = async (extra: Partial<Parameters<typeof startHost>[0]> = {}) => {
  store = createShareStore(mkdtempSync(join(work, 'home-')));
  const host = await startHost({ roundPath, port: 0, assets: { boardDir, pageScript }, publicUrl: PUBLIC, shares: store, ...extra });
  hosts.push(host);
  return host;
};
const roundId = () => JSON.parse(readFileSync(roundPath, 'utf8')).id as string;
const cookieOf = (reply: Reply) => String(reply.headers['set-cookie']?.[0] ?? '').split(';')[0];
const create = async (host: Host, body: object = {}) => JSON.parse((await call(host, '/__rb/shares', { method: 'POST', body, headers: { origin: `http://127.0.0.1:${host.port}` } })).text) as { id: string; token: string; url: string };
const enter = async (host: Host, token: string) => cookieOf(await call(host, `/s/${token}`, { as: 'public' }));

describe('the gate in front of the public address', () => {
  it('G1: without a link the public address is closed; the person at this machine is not affected', async () => {
    const host = await open();
    expect((await call(host, '/__rb/config', { as: 'public' })).status).toBe(401);
    expect((await call(host, '/__rb/answers', { as: 'public' })).status).toBe(401);
    expect((await call(host, '/__rb/config')).status).toBe(200);
  });

  it('G2: a good link becomes a cookie and the board; the visitor is not shown the local paths and has no Share button', async () => {
    const host = await open();
    const link = await create(host);
    expect(link.url).toBe(`${PUBLIC}/s/${link.token}`);
    const entered = await call(host, `/s/${link.token}`, { as: 'public' });
    expect(entered.status).toBe(302);
    expect(entered.headers.location).toBe('/__rb/');
    expect(entered.headers['referrer-policy']).toBe('no-referrer');
    expect(String(entered.headers['set-cookie'])).toMatch(/HttpOnly; SameSite=Lax.*Secure/);
    const config = JSON.parse((await call(host, '/__rb/config', { as: 'public', headers: { cookie: cookieOf(entered) } })).text);
    expect(config).toMatchObject({ round: roundId(), roundPath: '' });
    expect(config.share).toBeUndefined();
    expect(JSON.parse((await call(host, '/__rb/config')).text).share).toEqual({ available: true, reason: '', code: 'ok', hint: null });
  });

  it('G3: a wrong link says only that it is closed, and Stop sharing closes an open visit at once', async () => {
    const host = await open();
    expect((await call(host, '/s/nope', { as: 'public' })).text).toMatch(/closed or missing/);
    const link = await create(host);
    const cookie = await enter(host, link.token);
    expect((await call(host, '/__rb/round', { as: 'public', headers: { cookie } })).status).toBe(200);
    const stopped = await call(host, `/__rb/shares/${link.id}/revoke`, { method: 'POST', body: {}, headers: { origin: `http://127.0.0.1:${host.port}` } });
    expect(JSON.parse(stopped.text)).toEqual({ revoked: true });
    expect((await call(host, '/__rb/round', { as: 'public', headers: { cookie } })).status).toBe(401);
  });

  it('G4: a request that a tunnel forwarded is not the person at this machine, even with a local Host', async () => {
    const host = await open();
    expect((await call(host, '/__rb/config', { headers: { 'x-forwarded-for': '203.0.113.9' } })).status).toBe(401);
    expect((await call(host, '/__rb/config', { headers: { 'cf-connecting-ip': '203.0.113.9' } })).status).toBe(401);
  });

  it('G5: a view-only link reads but cannot answer; an answering link can, and one "after Submit" closes when the round is submitted', async () => {
    const host = await open();
    const viewer = await enter(host, (await create(host, { access: 'view' })).token);
    const post = (cookie: string, body: object) => call(host, '/__rb/answers', { as: 'public', method: 'POST', headers: { cookie, origin: PUBLIC }, body });
    expect((await call(host, '/__rb/answers', { as: 'public', headers: { cookie: viewer } })).status).toBe(200);
    expect((await post(viewer, { answers: {} })).status).toBe(403);
    const once = await create(host, { expiry: { kind: 'submit' } });
    const cookie = await enter(host, once.token);
    expect((await post(cookie, { answers: {} })).status).toBe(200);
    const round = JSON.parse((await call(host, '/__rb/round')).text);
    const answers = Object.fromEntries(round.items.map((item: { id: string; options: { value: string }[] }) => [item.id, { answer: item.options[0].value, note: '', timestamp: '2026-12-08T00:00:00.000Z' }]));
    expect((await post(cookie, { answers, submit: true })).status).toBe(200);
    await new Promise((done) => setTimeout(done, 100));
    expect((await call(host, '/__rb/round', { as: 'public', headers: { cookie } })).status).toBe(401);
  });

  it('G6: a link of another round opens nothing here', async () => {
    const host = await open();
    const other = store.create({ roundId: 'some-other-round' });
    expect((await call(host, `/s/${other.token}`, { as: 'public' })).status).toBe(404);
  });

  it('G7: the page under review never gets the link cookie', async () => {
    const host = await open({ target: `${targetUrl}/` });
    const cookie = await enter(host, (await create(host)).token);
    cookiesSeenByTarget.length = 0;
    expect((await call(host, '/', { as: 'public', headers: { cookie: `${cookie}; theme=dark` } })).status).toBe(200);
    expect(cookiesSeenByTarget.join('|')).not.toContain('rb_share');
  });
});

describe('managing the links', () => {
  it('M1: only the person at this machine lists, creates or stops links; a visitor and a foreign page cannot', async () => {
    const host = await open();
    const link = await create(host);
    const cookie = await enter(host, link.token);
    expect((await call(host, '/__rb/shares', { as: 'public', headers: { cookie } })).status).toBe(403);
    const foreign = await call(host, '/__rb/shares', { method: 'POST', body: {}, headers: { origin: 'https://evil.example' } });
    expect(foreign.status).toBe(403);
    const listed = JSON.parse((await call(host, '/__rb/shares')).text);
    expect(listed).toMatchObject({ available: true, publicUrl: PUBLIC });
    expect(listed.shares.map((entry: { id: string }) => entry.id)).toEqual([link.id]);
    expect(JSON.stringify(listed)).not.toContain(link.token);
  });

  it('M2: access and expiry of an open link can change, and Regenerate kills the old link', async () => {
    const host = await open();
    const link = await create(host);
    const own = { origin: `http://127.0.0.1:${host.port}` };
    const changed = JSON.parse((await call(host, `/__rb/shares/${link.id}`, { method: 'POST', headers: own, body: { access: 'view', expiry: { kind: 'days', days: 7 } } })).text);
    expect(changed).toMatchObject({ access: 'view', expiry: { kind: 'days', days: 7 } });
    const fresh = JSON.parse((await call(host, `/__rb/shares/${link.id}/regenerate`, { method: 'POST', headers: own, body: {} })).text);
    expect((await call(host, `/s/${link.token}`, { as: 'public' })).status).toBe(404);
    expect((await call(host, `/s/${fresh.token}`, { as: 'public' })).status).toBe(302);
    expect((await call(host, '/__rb/shares', { method: 'POST', headers: own, body: { expiry: { kind: 'days', days: 0 } } })).status).toBe(400);
  });

  it('M3: an agent asks, nothing is shared until the person allows, and then the agent gets the link', async () => {
    const host = await open();
    const own = { origin: `http://127.0.0.1:${host.port}` };
    const asked = JSON.parse((await call(host, '/__rb/share-requests', { method: 'POST', body: { access: 'view', note: 'for the PM' } })).text);
    expect(asked).toMatchObject({ state: 'pending', access: 'view', url: null });
    expect(JSON.parse((await call(host, '/__rb/shares')).text).shares).toEqual([]);
    expect(JSON.parse((await call(host, '/__rb/shares')).text).requests).toHaveLength(1);
    expect(JSON.parse((await call(host, `/__rb/share-requests/${asked.id}`)).text).state).toBe('pending');
    const allowed = JSON.parse((await call(host, `/__rb/share-requests/${asked.id}/allow`, { method: 'POST', headers: own, body: {} })).text);
    expect(allowed.state).toBe('allowed');
    expect(allowed.url).toMatch(new RegExp(`^${PUBLIC}/s/`));
    expect((await call(host, `/__rb/share-requests/${asked.id}/allow`, { method: 'POST', headers: own, body: {} })).status).toBe(409);
    expect((await call(host, new URL(allowed.url).pathname, { as: 'public' })).status).toBe(302);
    const denied = JSON.parse((await call(host, '/__rb/share-requests', { method: 'POST', body: {} })).text);
    expect(JSON.parse((await call(host, `/__rb/share-requests/${denied.id}/deny`, { method: 'POST', headers: own, body: {} })).text).state).toBe('denied');
  });
});

describe('when links are not available', () => {
  it('U1: without --public-url the board is as it was, says why (a code, with no tunnel named when none was set up), and makes no link', async () => {
    const host = await open({ publicUrl: undefined });
    expect((await call(host, '/__rb/config')).status).toBe(200);
    const config = JSON.parse((await call(host, '/__rb/config')).text);
    expect(config.share).toMatchObject({ available: false, code: 'no-public-url', hint: null });
    expect(config.share.reason).toMatch(/--public-url/);
    expect((await call(host, '/__rb/shares', { method: 'POST', body: {}, headers: { origin: `http://127.0.0.1:${host.port}` } })).status).toBe(409);
    expect(JSON.parse((await call(host, '/__rb/shares')).text)).toMatchObject({ available: false, code: 'no-public-url' });
    expect((await call(host, '/__rb/config', { as: 'public' })).status).toBe(403);
    expect((await call(host, '/__rb/answers')).status).toBe(200);
  });

  it('U1b: a tunnel that was set up is named in the reminder, with the address and the port to start the board with', async () => {
    const host = await open({ publicUrl: undefined, shareHint: { hostname: 'decide.example.com', port: 4747 } });
    expect(JSON.parse((await call(host, '/__rb/config')).text).share).toMatchObject({ code: 'no-public-url', hint: { hostname: 'decide.example.com', port: 4747 } });
  });

  it('U2: with two tunnels there are no links and the gate is not applied, as before', async () => {
    const host = await open({ target: `${targetUrl}/`, publicFrameUrl: 'https://frame.example.com' });
    const config = JSON.parse((await call(host, '/__rb/config')).text);
    expect(config.share.code).toBe('two-tunnels');
    expect(config.share.reason).toMatch(/one tunnel/);
    expect((await call(host, '/__rb/config', { as: 'public' })).status).toBe(200);
  });

  it('U3: a board started without a link store has no gate and offers no Share', async () => {
    const host = await open({ shares: undefined });
    expect((await call(host, '/__rb/config', { as: 'public' })).status).toBe(200);
    expect(JSON.parse((await call(host, '/__rb/config')).text).share).toBeUndefined();
  });
});
