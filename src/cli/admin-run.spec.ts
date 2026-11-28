// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type BoardEntry, createRegistry, type Registry } from '../registry/registry';
import type { Io } from './io';
import { run } from './run';

const entry = (over: Partial<BoardEntry> = {}): BoardEntry => ({
  id: 'b1',
  roundId: 'fx1',
  title: 'Pick an API style',
  project: '/work/alpha',
  roundPath: '/work/alpha/round.json',
  pid: 4242,
  port: 4801,
  url: 'http://127.0.0.1:4801/__rb/',
  startedAt: 0,
  updatedAt: 0,
  answered: 0,
  total: 3,
  ...over
});

describe('hub, ps and stop through run()', () => {
  let dir: string;
  let registry: Registry;
  let killed: [number, string][];
  const env = (extra: Partial<Io> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const opened: string[] = [];
    const io: Io = {
      out: (text) => void out.push(text),
      err: (text) => void err.push(text),
      assets: { boardDir: dir, pageScript: null },
      openBrowser: (url) => void opened.push(url),
      registry,
      admin: { probe: async (port) => (port === 4801 ? 'b1' : undefined), kill: (pid, signal) => void killed.push([pid, signal]), alive: () => true },
      ...extra
    };
    return { io, out, err, opened };
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-admin-run-'));
    registry = createRegistry(join(dir, 'home'));
    killed = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('D1: ps prints the boards of the registry and exits 0', async () => {
    registry.register(entry());
    const o = env();
    expect((await run(['ps'], o.io)).code).toBe(0);
    expect(o.out.join('')).toMatch(/b1\s+alpha\s+waiting/);
  });

  it('D2: stop <id> signals the recorded process once and says so; an unknown id exits 1 with the reason and signals nothing', async () => {
    registry.register(entry());
    const good = env();
    expect((await run(['stop', 'b1'], good.io)).code).toBe(0);
    expect(killed).toEqual([[4242, 'SIGTERM']]);
    expect(good.out.join('')).toContain('SIGTERM');
    const bad = env();
    expect((await run(['stop', 'nope'], bad.io)).code).toBe(1);
    expect(bad.err.join('')).toMatch(/not in the registry/i);
    expect(killed).toHaveLength(1);
  });

  it('D3: stop --stale reports what it stopped and what it cleared, and exits 1 only if something was refused', async () => {
    registry.register(entry({ id: 'b1' }));
    const o = env();
    expect((await run(['stop', '--stale', '--older-than', '1h'], { ...o.io }).then((r) => r)).code).toBe(0);
    expect(o.out.join('')).toMatch(/stopped: b1/i);
    const refusing = env({ admin: { probe: async () => 'someone-else', kill: () => undefined, alive: () => true } });
    expect((await run(['stop', '--stale', '--older-than', '1h'], refusing.io)).code).toBe(1);
    expect(refusing.err.join('')).toMatch(/b1/);
  });

  it('D4: hub starts on the port asked, prints its address, opens the browser only with --open, and hands main a handle to close it', async () => {
    const plain = env();
    const started = await run(['hub', '--port', '0'], plain.io);
    expect(started.code).toBe(0);
    expect(plain.out.join('')).toMatch(/Hub: http:\/\/127\.0\.0\.1:\d+\//);
    expect(plain.opened).toEqual([]);
    expect(registry.hubUrl()).toBeDefined();
    await started.keepAlive?.close();
    expect(registry.hubUrl()).toBeUndefined();
    const opening = env();
    const again = await run(['hub', '--port', '0', '--open'], opening.io);
    expect(opening.opened).toHaveLength(1);
    await again.keepAlive?.close();
  });

  it('D5: hub on a port that is taken exits 1 and says which port', async () => {
    const first = await run(['hub', '--port', '0'], env().io);
    const port = Number(/:(\d+)\//.exec(registry.hubUrl() ?? '')?.[1]);
    const o = env();
    expect((await run(['hub', '--port', String(port)], o.io)).code).toBe(1);
    expect(o.err.join('')).toContain(String(port));
    await first.keepAlive?.close();
  });
});
