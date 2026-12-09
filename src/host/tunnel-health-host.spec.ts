// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type IncomingHttpHeaders, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createShareStore } from '../share/share-store';

import { type Host, startHost } from './server';
import type { Asker } from './tunnel-health';

const PUBLIC = 'https://decide.example.com';
const work = mkdtempSync(join(tmpdir(), 'rb-health-host-'));
const boardDir = join(work, 'board');
const roundPath = join(work, 'round.json');
const hosts: Host[] = [];

beforeAll(() => {
  mkdirSync(boardDir);
  writeFileSync(join(boardDir, 'board.js'), '');
  writeFileSync(join(boardDir, 'board.css'), '');
  writeFileSync(roundPath, readFileSync(join(import.meta.dirname, 'fixtures/round.json')));
});
afterEach(async () => void (await Promise.all(hosts.splice(0).map((host) => host.close()))));
afterAll(() => rmSync(work, { recursive: true, force: true }));

type Reply = { status: number; headers: IncomingHttpHeaders; text: string };
const call = (host: Host, path: string, as: 'owner' | 'public'): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const headers = { host: as === 'public' ? 'decide.example.com' : `127.0.0.1:${host.port}` };
    const req = request({ hostname: '127.0.0.1', port: host.port, path, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(parts).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
const open = async (askOutside?: Asker, publicUrl = PUBLIC) => {
  const host = await startHost({ roundPath, port: 0, assets: { boardDir, pageScript: null }, publicUrl, shares: createShareStore(mkdtempSync(join(work, 'home-'))), askOutside, shareHealthEveryMs: 20 });
  hosts.push(host);
  return host;
};
const healthOf = async (host: Host) => (JSON.parse((await call(host, '/__rb/shares', 'owner')).text) as { health: { state: string; reason: string | null } | null }).health;
const until = async <T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> => {
  for (let at = 0; at < 100; at += 1) {
    const value = await read();
    if (done(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return read();
};

describe('the public address as the board sees it', () => {
  it('H1: the closed answer of the public address carries the gate header, the proof that it is this board that answered', async () => {
    const host = await open(async () => ({ ok: true }));
    const closed = await call(host, '/__rb/config', 'public');
    expect(closed.status).toBe(401);
    expect(closed.headers['x-deciboard-gate']).toBe('closed');
    expect((await call(host, '/__rb/config', 'owner')).headers['x-deciboard-gate']).toBeUndefined();
  });

  it('H2: the list the Share panel reads says checking, then ok, and then down with what was seen, once the address stops answering', async () => {
    let answer: 'good' | 'cut' = 'good';
    const host = await open(async () => (answer === 'good' ? { ok: true } : { ok: false, reason: 'the address answers HTTP 530, not this board' }));
    expect((await until(() => healthOf(host), (health) => health?.state === 'ok'))?.state).toBe('ok');
    answer = 'cut';
    expect(await until(() => healthOf(host), (health) => health?.state === 'down')).toMatchObject({ state: 'down', reason: 'the address answers HTTP 530, not this board' });
  });

  it('H3: with no address to ask (no public url, or a plain http one) the list says nothing about it', async () => {
    const plain = await open(async () => ({ ok: true }), 'http://127.0.0.1:9');
    expect(await healthOf(plain)).toBeNull();
  });
});
