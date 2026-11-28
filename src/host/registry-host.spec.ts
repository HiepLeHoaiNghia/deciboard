// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createRegistry, type Registry } from '../registry/registry';
import { type Host, startHost } from './server';

const fixtureRound = join(import.meta.dirname, 'fixtures/round.json');

const call = (url: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<{ status: number; text: string }> =>
  new Promise((resolve, reject) => {
    const req = request(url, { method: options.method ?? 'GET', headers: options.headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(options.body);
  });

describe('a board and the registry', () => {
  let work: string;
  let registry: Registry;
  let roundPath: string;
  let host: Host | undefined;
  const assets = { boardDir: tmpdir(), pageScript: null as string | null };
  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), 'deci-host-reg-'));
    mkdirSync(join(work, 'proj/.git'), { recursive: true });
    roundPath = join(work, 'proj/api.round.json');
    writeFileSync(roundPath, readFileSync(fixtureRound));
    registry = createRegistry(join(work, 'home'));
  });
  afterEach(async () => {
    await host?.close();
    host = undefined;
    rmSync(work, { recursive: true, force: true });
  });

  it('S1: it is registered when it starts, updated when answers are written, and gone when it closes', async () => {
    host = await startHost({ roundPath, port: 0, assets, registry });
    const [view] = registry.list({ now: Date.now() });
    expect(view).toMatchObject({
      id: host.id,
      roundId: 'fx1',
      project: join(work, 'proj'),
      roundPath,
      pid: process.pid,
      port: host.port,
      url: host.url,
      answered: 0,
      total: 4
    });
    expect(view.title).toBe(host.title);

    const posted = await call(`${host.url.replace(/__rb\/$/, '')}__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${host.port}` },
      body: JSON.stringify({ answers: { 'A-1': { answer: 'newest', note: '', timestamp: '2026-11-08T00:00:00.000Z' } } })
    });
    expect(posted.status).toBe(200);
    expect(registry.list({ now: Date.now() })[0]).toMatchObject({ answered: 1, total: 4 });

    await host.close();
    host = undefined;
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });

  it('S1: GET /__rb/identity answers with the id the registry holds, so a stop can tell a board from a reused process id', async () => {
    host = await startHost({ roundPath, port: 0, assets, registry });
    const reply = await call(`http://127.0.0.1:${host.port}/__rb/identity`);
    expect(reply.status).toBe(200);
    expect(JSON.parse(reply.text)).toEqual({ id: host.id });
    expect(registry.list({ now: Date.now() })[0].id).toBe(host.id);
  });

  it('S2: without a registry nothing is written anywhere, and the board still works', async () => {
    host = await startHost({ roundPath, port: 0, assets });
    expect(host.id).toMatch(/^[a-z0-9-]+$/);
    expect(registry.list({ now: Date.now() })).toEqual([]);
    expect((await call(`http://127.0.0.1:${host.port}/__rb/identity`)).status).toBe(200);
  });

  it('S3: a registry that cannot be written or read does not stop the board: it starts, takes answers and closes', async () => {
    const blocked = join(work, 'not-a-folder');
    writeFileSync(blocked, 'a file where the registry folder should be');
    host = await startHost({ roundPath, port: 0, assets, registry: createRegistry(join(blocked, 'home')) });
    const posted = await call(`http://127.0.0.1:${host.port}/__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${host.port}` },
      body: JSON.stringify({ answers: { 'A-1': { answer: 'newest', note: '', timestamp: '2026-11-08T00:00:00.000Z' } } })
    });
    expect(posted.status).toBe(200);
    await expect(host.close()).resolves.toBeUndefined();
    host = undefined;
  });
});
