import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type LockOptions = {
  /** Where lock files live; the OS temp folder in production, so the person's repo stays clean. */
  dir: string;
  /** A lock older than this is ignored, because its pid may belong to a different process by now. */
  ttlMs: number;
  now?: () => number;
  isAlive?: (pid: number) => boolean;
};

export type AskLock = { release: () => void };

/** Either the lock, or who holds it and where the lock file is (so a person can delete it by hand). */
export type LockAttempt = { held: true; lock: AskLock } | { held: false; pid: number; lockPath: string };

type Holder = { pid: number; startedAt: number };

/** One lock per round file: the same file under a relative and an absolute spelling shares it. */
export const lockPathFor = (roundPath: string, dir: string): string =>
  join(dir, `deciboard-ask-${createHash('sha1').update(resolve(roundPath)).digest('hex').slice(0, 16)}.lock`);

const processIsAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** The holder written in `lockPath`, or undefined when the file is missing, not JSON, or not shaped like a holder. */
const readHolder = (lockPath: string): Holder | undefined => {
  try {
    const value = JSON.parse(readFileSync(lockPath, 'utf8')) as Partial<Holder> | null;
    return typeof value?.pid === 'number' && typeof value.startedAt === 'number'
      ? { pid: value.pid, startedAt: value.startedAt }
      : undefined;
  } catch {
    return undefined;
  }
};

const removeQuietly = (lockPath: string): void => {
  try {
    unlinkSync(lockPath);
  } catch {
    // already gone
  }
};

/** Creates the file only if it does not exist (`wx`), so two asks starting together cannot both win. */
const createExclusive = (lockPath: string, holder: Holder): boolean => {
  let fd: number;
  try {
    fd = openSync(lockPath, 'wx');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return false;
    }
    throw error;
  }
  try {
    writeSync(fd, JSON.stringify(holder));
  } finally {
    closeSync(fd);
  }
  return true;
};

/**
 * Takes the lock of `roundPath`. A lock whose process is gone, that is older than `ttlMs`, or that cannot be read is replaced.
 * Two asks that both find the same stale lock in the same instant can still race on removing it; the window is the gap between
 * one read and one unlink, and the worst outcome is two boards on one round, not a lost answer.
 */
export function acquireAskLock(roundPath: string, options: LockOptions): LockAttempt {
  const { dir, ttlMs, now = Date.now, isAlive = processIsAlive } = options;
  const lockPath = lockPathFor(roundPath, dir);
  const mine: Holder = { pid: process.pid, startedAt: now() };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (createExclusive(lockPath, mine)) {
      return {
        held: true,
        lock: {
          release: () => {
            // never remove a lock another process has taken over since
            if (readHolder(lockPath)?.pid === process.pid) {
              removeQuietly(lockPath);
            }
          }
        }
      };
    }
    const holder = readHolder(lockPath);
    if (holder && isAlive(holder.pid) && now() - holder.startedAt < ttlMs) {
      return { held: false, pid: holder.pid, lockPath };
    }
    removeQuietly(lockPath);
  }
  return { held: false, pid: readHolder(lockPath)?.pid ?? 0, lockPath };
}
