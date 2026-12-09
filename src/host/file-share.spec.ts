// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type IncomingHttpHeaders, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createShareStore } from '../share/share-store';

import { type Host, startHost } from './server';

const PUBLIC = 'https://decide.example.com';
const work = mkdtempSync(join(tmpdir(), 'rb-file-share-'));
const boardDir = join(work, 'board');
const roundPath = join(work, 'round.json');
const answersPath = join(work, 'round.answers.json');
const hosts: Host[] = [];
const fixture = readFileSync(join(import.meta.dirname, 'fixtures/round.json'), 'utf8');
const round = JSON.parse(fixture) as { id: string; title: string; items: { id: string; options: { value: string }[] }[] };

beforeAll(() => {
  mkdirSync(boardDir);
  writeFileSync(join(boardDir, 'board.js'), 'window.boardLoaded = true;');
  writeFileSync(join(boardDir, 'board.css'), '.rb-root{}');
  writeFileSync(roundPath, fixture);
});
afterEach(async () => {
  await Promise.all(hosts.splice(0).map((host) => host.close()));
  rmSync(answersPath, { force: true });
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

type Reply = { status: number; headers: IncomingHttpHeaders; text: string };
const call = (host: Host, path: string, options: { as?: 'owner' | 'public'; method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const headers = { host: options.as === 'public' ? 'decide.example.com' : `127.0.0.1:${host.port}`, ...options.headers };
    const req = request({ hostname: '127.0.0.1', port: host.port, path, method: options.method ?? 'GET', headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(parts).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(options.body);
  });
const open = async (dir = boardDir) => {
  const host = await startHost({ roundPath, port: 0, assets: { boardDir: dir, pageScript: null }, publicUrl: PUBLIC, shares: createShareStore(mkdtempSync(join(work, 'home-'))) });
  hosts.push(host);
  return host;
};
const own = (host: Host) => ({ origin: `http://127.0.0.1:${host.port}`, 'content-type': 'application/json' });
const replyOf = (overrides: Record<string, unknown> = {}, complete = true) =>
  JSON.stringify({ deciboard: 'reply', version: 1, round: round.id, savedAt: '2026-12-09T10:00:00.000Z', body: { answers: Object.fromEntries(round.items.slice(0, complete ? undefined : 1).map((item) => [item.id, { answer: item.options[0].value }])), submit: true }, ...overrides });

describe('the file to send', () => {
  it('D1: the person at this machine gets the whole board with the round inside it, as a download named after the round', async () => {
    const host = await open();
    const got = await call(host, '/__rb/answerable');
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toMatch(/text\/html/);
    expect(got.headers['content-disposition']).toBe(`attachment; filename="${round.id}.answerable.html"`);
    expect(got.text).toContain('id="rb-standalone"');
    expect(got.text).toContain(round.title);
    expect(got.text).toContain('window.boardLoaded = true;');
  });

  it('D2: a visitor with a link may not take it, nor may a person with no link; with no build there is nothing to put in the file and it says so', async () => {
    const host = await open();
    const link = JSON.parse((await call(host, '/__rb/shares', { method: 'POST', headers: own(host), body: '{}' })).text) as { token: string };
    const cookie = String((await call(host, `/s/${link.token}`, { as: 'public' })).headers['set-cookie']?.[0]).split(';')[0];
    expect((await call(host, '/__rb/answerable', { as: 'public', headers: { cookie } })).status).toBe(403);
    expect((await call(host, '/__rb/answerable', { as: 'public' })).status).toBe(401);
    const unbuilt = await open(join(work, 'nothing-here'));
    const none = await call(unbuilt, '/__rb/answerable');
    expect(none.status).toBe(404);
    expect(JSON.parse(none.text).error).toMatch(/not built/);
  });
});

describe('the reply that comes back', () => {
  it('R1: a complete reply becomes the answers file by the host\'s own rules, and the host says how many were answered', async () => {
    const host = await open();
    const got = await call(host, '/__rb/receive', { method: 'POST', headers: own(host), body: replyOf() });
    expect(JSON.parse(got.text)).toEqual({ status: 'answered', answered: 4, total: 4, unanswered: 0 });
    const file = JSON.parse(readFileSync(answersPath, 'utf8')) as { status: string; submitted: boolean; answers: unknown[]; fingerprints?: object };
    expect(file).toMatchObject({ status: 'answered', submitted: true });
    expect(file.answers).toHaveLength(4);
    expect(Object.keys(file.fingerprints ?? {})).toHaveLength(4);
  });

  it('R2: an incomplete reply stays in progress and says what is left', async () => {
    const host = await open();
    const got = await call(host, '/__rb/receive', { method: 'POST', headers: own(host), body: replyOf({}, false) });
    expect(JSON.parse(got.text)).toMatchObject({ status: 'in-progress', answered: 1, total: 4, unanswered: 3 });
  });

  it('R3: the reply of another round, a file that is not a reply, a visitor and a page of another site are all refused, and nothing is written', async () => {
    const host = await open();
    const other = await call(host, '/__rb/receive', { method: 'POST', headers: own(host), body: replyOf({ round: 'another-round' }) });
    expect(other.status).toBe(409);
    expect(JSON.parse(other.text).error).toContain('another-round');
    expect((await call(host, '/__rb/receive', { method: 'POST', headers: own(host), body: '{"hello":1}' })).status).toBe(400);
    expect((await call(host, '/__rb/receive', { method: 'POST', headers: { ...own(host), origin: 'https://evil.example.com' }, body: replyOf() })).status).toBe(403);
    const link = JSON.parse((await call(host, '/__rb/shares', { method: 'POST', headers: own(host), body: '{}' })).text) as { token: string };
    const cookie = String((await call(host, `/s/${link.token}`, { as: 'public' })).headers['set-cookie']?.[0]).split(';')[0];
    expect((await call(host, '/__rb/receive', { as: 'public', method: 'POST', headers: { cookie, origin: PUBLIC, 'content-type': 'application/json' }, body: replyOf() })).status).toBe(403);
    expect(() => readFileSync(answersPath, 'utf8')).toThrow();
  });
});
