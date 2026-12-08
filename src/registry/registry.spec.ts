// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type BoardEntry, createRegistry, STALE_ANSWERED_MS, STALE_WAITING_MS } from './registry';

const entry = (over: Partial<BoardEntry> = {}): BoardEntry => ({
  id: 'b1',
  roundId: 'fx1',
  title: 'A title',
  project: '/work/alpha',
  roundPath: '/work/alpha/round.json',
  pid: process.pid,
  port: 4800,
  url: 'http://127.0.0.1:4800/__rb/',
  startedAt: 1_000,
  updatedAt: 1_000,
  answered: 0,
  total: 4,
  ...over
});

/** A pid that certainly belongs to no process: a child that has already exited. */
const deadPid = (): number => {
  const child = spawnSync(process.execPath, ['-e', '']);
  return child.pid;
};

describe('the registry of running boards', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-registry-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('R1: a registered board is written as its own file and read back with every field', () => {
    const registry = createRegistry(dir);
    registry.register(entry());
    expect(readdirSync(join(dir, 'boards'))).toEqual(['b1.json']);
    const [view] = registry.list({ now: 2_000 });
    expect(view).toMatchObject(entry());
    expect(view.status).toBe('waiting');
  });

  it('R2: twelve real processes registering five boards each at the same time leave sixty whole files and no temporary file', async () => {
    const script = join(dir, 'writer.mjs');
    writeFileSync(
      script,
      `import { createRegistry } from ${JSON.stringify(pathToFileURL(join(import.meta.dirname, 'registry.ts')).href)};
       const registry = createRegistry(${JSON.stringify(dir)});
       const who = process.argv[2];
       for (let n = 0; n < 5; n += 1) {
         registry.register({ id: who + '-' + n, roundId: 'r', title: 't'.repeat(2000), project: '/p', roundPath: '/p/r.json', pid: process.pid, port: 1, url: 'u', startedAt: 1, updatedAt: 1, answered: 0, total: 1 });
         registry.update(who + '-' + n, { answered: 1, updatedAt: 2 });
       }`
    );
    const runs = Array.from({ length: 12 }, (_, who) =>
      new Promise<number | null>((done) => {
        spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', script, String(who)], { stdio: 'ignore' }).on('exit', done);
      })
    );
    expect(await Promise.all(runs)).toEqual(Array(12).fill(0));
    const files = readdirSync(join(dir, 'boards'));
    expect(files).toHaveLength(60);
    expect(files.every((name) => name.endsWith('.json'))).toBe(true);
    for (const name of files) expect(JSON.parse(readFileSync(join(dir, 'boards', name), 'utf8')).answered).toBe(1);
  }, 60_000);

  it('R3: the list puts waiting boards first, then answered, then stopped, each newest first', () => {
    const registry = createRegistry(dir);
    const dead = deadPid();
    registry.register(entry({ id: 'old-wait', updatedAt: 10 }));
    registry.register(entry({ id: 'new-wait', updatedAt: 30 }));
    registry.register(entry({ id: 'done', updatedAt: 40, answered: 4 }));
    registry.register(entry({ id: 'gone', updatedAt: 50, pid: dead }));
    expect(registry.list({ now: 100 }).map((view) => `${view.id}:${view.status}`)).toEqual([
      'new-wait:waiting',
      'old-wait:waiting',
      'done:answered',
      'gone:stopped'
    ]);
  });

  it('R4: a board whose process is gone is stopped, whatever its answers say', () => {
    const registry = createRegistry(dir);
    registry.register(entry({ id: 'x', pid: deadPid(), answered: 4 }));
    expect(registry.list({ now: 2_000 })[0].status).toBe('stopped');
    registry.register(entry({ id: 'y', answered: 4 }));
    expect(registry.list({ now: 2_000 }).find((view) => view.id === 'y')?.status).toBe('answered');
  });

  it('R5: update changes the counts and the time and keeps the rest', () => {
    const registry = createRegistry(dir);
    registry.register(entry());
    registry.update('b1', { answered: 2, updatedAt: 5_000 });
    expect(registry.list({ now: 6_000 })[0]).toMatchObject({ answered: 2, total: 4, updatedAt: 5_000, title: 'A title', port: 4800 });
    registry.update('nobody', { answered: 1, updatedAt: 1 });
    expect(registry.list({ now: 6_000 })).toHaveLength(1);
  });

  it('R6: unregister removes the file, and doing it twice is harmless', () => {
    const registry = createRegistry(dir);
    registry.register(entry());
    registry.unregister('b1');
    registry.unregister('b1');
    expect(registry.list({ now: 2_000 })).toEqual([]);
  });

  it('R7: a half-written file, a file that is not JSON and a file of the wrong shape are skipped, not fatal', () => {
    const registry = createRegistry(dir);
    registry.register(entry({ id: 'good' }));
    mkdirSync(join(dir, 'boards'), { recursive: true });
    writeFileSync(join(dir, 'boards', 'cut.json'), '{"id":"cut","roundId":"r","tit');
    writeFileSync(join(dir, 'boards', 'text.json'), 'not json at all');
    writeFileSync(join(dir, 'boards', 'shape.json'), JSON.stringify({ id: 'shape', pid: 'not a number' }));
    writeFileSync(join(dir, 'boards', 'note.txt'), 'ignored');
    expect(registry.list({ now: 2_000 }).map((view) => view.id)).toEqual(['good']);
  });

  it('R9: a waiting board is stale after twelve hours, an answered one after fifteen idle minutes, and neither before', () => {
    const registry = createRegistry(dir);
    registry.register(entry({ id: 'wait', startedAt: 0, updatedAt: 0 }));
    registry.register(entry({ id: 'done', startedAt: 0, updatedAt: 0, answered: 4 }));
    const at = (now: number) => Object.fromEntries(registry.list({ now }).map((view) => [view.id, view.stale]));
    expect(at(STALE_ANSWERED_MS - 1)).toEqual({ wait: false, done: false });
    expect(at(STALE_ANSWERED_MS)).toEqual({ wait: false, done: true });
    expect(at(STALE_WAITING_MS - 1)).toEqual({ wait: false, done: true });
    expect(at(STALE_WAITING_MS)).toEqual({ wait: true, done: true });
    expect(registry.list({ now: 1_000, staleAfterMs: 500 }).find((view) => view.id === 'wait')?.stale).toBe(true);
  });

  it('the hub address is kept in its own file, read only while that process lives', () => {
    const registry = createRegistry(dir);
    expect(registry.hubUrl()).toBeUndefined();
    registry.writeHub({ pid: process.pid, port: 4700 });
    expect(registry.hubUrl()).toBe('http://127.0.0.1:4700/');
    registry.writeHub({ pid: deadPid(), port: 4700 });
    expect(registry.hubUrl()).toBeUndefined();
    registry.clearHub();
    registry.clearHub();
  });
});
