// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { formatPs, stopBoard, stopStale } from './admin';
import { type BoardEntry, createRegistry, type Registry, STALE_WAITING_MS } from './registry';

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

describe('ps and stop', () => {
  let dir: string;
  let registry: Registry;
  let killed: [number, string][];
  const kill = (pid: number, signal: 'SIGTERM') => void killed.push([pid, signal]);
  const alive = () => true;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-admin-'));
    registry = createRegistry(dir);
    killed = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('A1: a board that is not in the registry is refused and nothing is signalled', async () => {
    registry.register(entry({ id: 'known' }));
    const result = await stopBoard('stranger', { registry, probe: async () => 'known', kill, alive });
    expect(result).toEqual({ ok: false, reason: expect.stringMatching(/not in the registry/i) });
    expect(killed).toEqual([]);
  });

  it('A1: a process id typed instead of a board id is refused too', async () => {
    registry.register(entry({ id: 'known', pid: 4242 }));
    const result = await stopBoard('4242', { registry, probe: async () => 'known', kill, alive });
    expect(result.ok).toBe(false);
    expect(killed).toEqual([]);
  });

  it('A2: when the port answers with another identity, or does not answer, the process id is not trusted and nothing is signalled', async () => {
    registry.register(entry({ id: 'b1' }));
    const other = await stopBoard('b1', { registry, probe: async () => 'someone-else', kill, alive });
    expect(other).toEqual({ ok: false, reason: expect.stringMatching(/identity|not the board/i) });
    const silent = await stopBoard('b1', { registry, probe: async () => undefined, kill, alive });
    expect(silent.ok).toBe(false);
    expect(killed).toEqual([]);
  });

  it('A2: a board whose process is already gone is reported as stopped and its file is removed, with no signal', async () => {
    registry.register(entry({ id: 'b1' }));
    const result = await stopBoard('b1', { registry, probe: async () => 'b1', kill, alive: () => false });
    expect(result).toEqual({ ok: true, note: expect.stringMatching(/already stopped/i) });
    expect(killed).toEqual([]);
    expect(registry.list({ now: 1 })).toEqual([]);
  });

  it('A3: with a matching identity and a living process, exactly one SIGTERM goes to the recorded process id', async () => {
    registry.register(entry({ id: 'b1', pid: 4242 }));
    const result = await stopBoard('b1', { registry, probe: async (port) => (port === 4801 ? 'b1' : undefined), kill, alive });
    expect(result.ok).toBe(true);
    expect(killed).toEqual([[4242, 'SIGTERM']]);
  });

  it('A4: stop --stale stops the stale boards that are alive, clears the files of dead ones, and leaves the rest alone', async () => {
    registry.register(entry({ id: 'old-wait', pid: 11, port: 5001, startedAt: 0, updatedAt: 0 }));
    registry.register(entry({ id: 'fresh', pid: 12, port: 5002, startedAt: STALE_WAITING_MS, updatedAt: STALE_WAITING_MS }));
    registry.register(entry({ id: 'dead', pid: 13, port: 5003, startedAt: 0, updatedAt: 0 }));
    registry.register(entry({ id: 'impostor', pid: 14, port: 5004, startedAt: 0, updatedAt: 0 }));
    const ids: Record<number, string> = { 5001: 'old-wait', 5002: 'fresh', 5004: 'not-impostor' };
    const result = await stopStale(
      { registry, probe: async (port) => ids[port], kill, alive: (pid) => pid !== 13 },
      { now: STALE_WAITING_MS + 1_000 }
    );
    expect(result.stopped).toEqual(['old-wait']);
    expect(result.removed).toEqual(['dead']);
    expect(result.refused.map((item) => item.id)).toEqual(['impostor']);
    expect(killed).toEqual([[11, 'SIGTERM']]);
    expect(registry.list({ now: STALE_WAITING_MS + 1_000, alive }).map((view) => view.id).sort()).toEqual(['fresh', 'impostor', 'old-wait']);
  });

  it('A4: --older-than moves the threshold', async () => {
    registry.register(entry({ id: 'young', pid: 21, port: 5101, startedAt: 0, updatedAt: 0 }));
    const none = await stopStale({ registry, probe: async () => 'young', kill, alive }, { now: 5_000 });
    expect(none.stopped).toEqual([]);
    const some = await stopStale({ registry, probe: async () => 'young', kill, alive }, { now: 5_000, olderThanMs: 1_000 });
    expect(some.stopped).toEqual(['young']);
  });

  it('A5: ps prints one line per board with id, project, status, age and a stale mark, and says so when there is none', () => {
    registry.register(entry({ id: 'a1', title: 'Pick an API style', startedAt: 0, updatedAt: 0 }));
    registry.register(entry({ id: 'a2', title: 'Done one', answered: 3, startedAt: 0, updatedAt: 0 }));
    const text = formatPs(registry.list({ now: 3 * 3_600_000, alive }), 3 * 3_600_000);
    expect(text).toMatch(/a1\s+alpha\s+waiting\s+3h/);
    expect(text).toMatch(/a2\s+alpha\s+answered/);
    expect(text).toMatch(/a2[^\n]*stale/);
    expect(text).not.toMatch(/a1[^\n]*stale/);
    expect(formatPs([], 0)).toMatch(/no boards/i);
  });
});
