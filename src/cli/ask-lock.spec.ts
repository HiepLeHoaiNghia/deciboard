// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { acquireAskLock, lockPathFor } from './ask-lock';

const HOUR = 60 * 60 * 1000;
const newDir = () => mkdtempSync(join(tmpdir(), 'rb-locks-'));
const alive = () => true;

describe('the ask lock', () => {
  it('L1: a lock held by a live process cannot be taken, and the refusal carries the holder pid and the lock path', () => {
    const dir = newDir();
    const first = acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, isAlive: alive });
    expect(first.held).toBe(true);
    const second = acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, isAlive: alive });
    expect(second).toEqual({ held: false, pid: process.pid, lockPath: lockPathFor('/r/a.round.json', dir) });
  });

  it('L2: a lock whose process is dead is replaced', () => {
    const dir = newDir();
    const lockPath = lockPathFor('/r/a.round.json', dir);
    writeFileSync(lockPath, JSON.stringify({ pid: 999_999, startedAt: Date.now() }));
    const taken = acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, isAlive: (pid) => pid !== 999_999 });
    expect(taken.held).toBe(true);
    expect(JSON.parse(readFileSync(lockPath, 'utf8'))).toMatchObject({ pid: process.pid });
  });

  it('L3: a lock older than the limit is ignored even when its pid looks alive (the pid may belong to something else now)', () => {
    const dir = newDir();
    const lockPath = lockPathFor('/r/a.round.json', dir);
    const now = 10 * HOUR;
    writeFileSync(lockPath, JSON.stringify({ pid: 4242, startedAt: now - HOUR - 1 }));
    expect(acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, now: () => now, isAlive: alive }).held).toBe(true);

    writeFileSync(lockPath, JSON.stringify({ pid: 4242, startedAt: now - HOUR + 1000 }));
    expect(acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, now: () => now, isAlive: alive }).held).toBe(false);
  });

  it('L4: releasing frees the lock, twice is harmless, and a lock that another process took over is left alone', () => {
    const dir = newDir();
    const taken = acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, isAlive: alive });
    if (!taken.held) {
      throw new Error('the first lock must be taken');
    }
    const lockPath = lockPathFor('/r/a.round.json', dir);
    expect(existsSync(lockPath)).toBe(true);
    taken.lock.release();
    taken.lock.release();
    expect(existsSync(lockPath)).toBe(false);
    expect(acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, isAlive: alive }).held).toBe(true);

    const again = acquireAskLock('/r/b.round.json', { dir, ttlMs: HOUR, isAlive: alive });
    if (!again.held) {
      throw new Error('the lock for b must be taken');
    }
    const otherHolder = JSON.stringify({ pid: process.pid + 1, startedAt: Date.now() });
    writeFileSync(lockPathFor('/r/b.round.json', dir), otherHolder);
    again.lock.release();
    expect(readFileSync(lockPathFor('/r/b.round.json', dir), 'utf8')).toBe(otherHolder);
  });

  it('L5: two different rounds do not block each other', () => {
    const dir = newDir();
    const a = acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, isAlive: alive });
    const b = acquireAskLock('/r/b.round.json', { dir, ttlMs: HOUR, isAlive: alive });
    expect(a.held && b.held).toBe(true);
    expect(readdirSync(dir).filter((name) => name.endsWith('.lock'))).toHaveLength(2);
  });

  it('L6: a lock file that is not JSON counts as no lock and does not crash', () => {
    const dir = newDir();
    writeFileSync(lockPathFor('/r/a.round.json', dir), 'not json at all {');
    expect(acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, isAlive: alive }).held).toBe(true);
    writeFileSync(lockPathFor('/r/a.round.json', dir), JSON.stringify({ pid: 'x' }));
    expect(acquireAskLock('/r/a.round.json', { dir, ttlMs: HOUR, isAlive: alive }).held).toBe(true);
  });

  it('L7: a relative and an absolute spelling of one round share one lock; the lock is kept out of the round folder', () => {
    const dir = newDir();
    const relativePath = 'src/../package.json';
    expect(lockPathFor(relativePath, dir)).toBe(lockPathFor(resolve(relativePath), dir));
    expect(lockPathFor(relativePath, dir).startsWith(dir)).toBe(true);
    expect(lockPathFor('/r/a.round.json', dir)).not.toBe(lockPathFor('/r/b.round.json', dir));
  });
});
