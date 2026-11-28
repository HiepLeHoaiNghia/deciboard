// Only node built-ins, so a test can run this file in a child process and prove that concurrent writers never corrupt it.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** What one running board writes about itself. Its status is not stored: it is worked out when read, because a killed board writes nothing. */
export interface BoardEntry {
  id: string;
  roundId: string;
  title: string;
  /** The root folder of the project the round belongs to (a git checkout, or the folder that holds the round). */
  project: string;
  roundPath: string;
  pid: number;
  port: number;
  url: string;
  startedAt: number;
  updatedAt: number;
  answered: number;
  total: number;
}

export type BoardStatus = 'waiting' | 'answered' | 'stopped';
export interface BoardView extends BoardEntry {
  status: BoardStatus;
  /** Waiting for too long, or answered and left running: a candidate for `stop --stale`. */
  stale: boolean;
}

/** A board nobody answered for this long is stale. */
export const STALE_WAITING_MS = 12 * 3_600_000;
/** A board that has all its answers and is still running after this long is stale. */
export const STALE_ANSWERED_MS = 15 * 60_000;

export interface ListOptions {
  now?: number;
  /** Replaces STALE_WAITING_MS. */
  staleAfterMs?: number;
  /** Whether a process exists; the real `kill(pid, 0)` when absent. */
  alive?: (pid: number) => boolean;
}

export interface HubInfo {
  pid: number;
  port: number;
}

export interface Registry {
  dir: string;
  register: (entry: BoardEntry) => void;
  update: (id: string, patch: Partial<Pick<BoardEntry, 'answered' | 'total' | 'updatedAt'>>) => void;
  unregister: (id: string) => void;
  list: (options?: ListOptions) => BoardView[];
  writeHub: (info: HubInfo) => void;
  clearHub: () => void;
  hubUrl: (alive?: (pid: number) => boolean) => string | undefined;
}

const ID = /^[a-z0-9][a-z0-9-]*$/;

export const newBoardId = (): string => `b-${randomBytes(4).toString('hex')}`;

/** Whether a process with this id exists (one that exists but is not ours still counts). */
export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isString = (value: unknown): value is string => typeof value === 'string';

function asEntry(value: unknown): BoardEntry | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (!isString(v.id) || !ID.test(v.id)) return undefined;
  if (![v.roundId, v.title, v.project, v.roundPath, v.url].every(isString)) return undefined;
  if (![v.pid, v.port, v.startedAt, v.updatedAt, v.answered, v.total].every(isNumber)) return undefined;
  return v as unknown as BoardEntry;
}

/** One writer, one file: it is written beside the file and renamed into place, so a reader sees the old whole file or the new whole file. */
function writeAtomic(path: string, text: string): void {
  const temporary = `${path}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, text);
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

export function createRegistry(dir: string): Registry {
  const boards = join(dir, 'boards');
  const fileOf = (id: string): string => {
    if (!ID.test(id)) throw new Error(`Not a board id: ${id}`);
    return join(boards, `${id}.json`);
  };
  const read = (id: string): BoardEntry | undefined => {
    try {
      return asEntry(JSON.parse(readFileSync(fileOf(id), 'utf8')));
    } catch {
      return undefined;
    }
  };
  const hubFile = join(dir, 'hub.json');

  return {
    dir,
    register(entry) {
      mkdirSync(boards, { recursive: true });
      writeAtomic(fileOf(entry.id), `${JSON.stringify(entry)}\n`);
    },
    update(id, patch) {
      const current = read(id);
      if (!current) return;
      writeAtomic(fileOf(id), `${JSON.stringify({ ...current, ...patch })}\n`);
    },
    unregister(id) {
      rmSync(fileOf(id), { force: true });
    },
    list({ now = Date.now(), staleAfterMs = STALE_WAITING_MS, alive = pidAlive } = {}) {
      let names: string[];
      try {
        names = readdirSync(boards);
      } catch {
        return [];
      }
      const rank: Record<BoardStatus, number> = { waiting: 0, answered: 1, stopped: 2 };
      return names
        .filter((name) => name.endsWith('.json'))
        .flatMap((name) => {
          const entry = read(name.slice(0, -'.json'.length));
          if (!entry) return [];
          const status: BoardStatus = !alive(entry.pid) ? 'stopped' : entry.total > 0 && entry.answered >= entry.total ? 'answered' : 'waiting';
          const stale =
            status === 'waiting' ? now - entry.startedAt >= staleAfterMs : status === 'answered' ? now - entry.updatedAt >= STALE_ANSWERED_MS : false;
          return [{ ...entry, status, stale }];
        })
        .sort((a, b) => rank[a.status] - rank[b.status] || b.updatedAt - a.updatedAt);
    },
    writeHub(info) {
      mkdirSync(dir, { recursive: true });
      writeAtomic(hubFile, `${JSON.stringify(info)}\n`);
    },
    clearHub() {
      rmSync(hubFile, { force: true });
    },
    hubUrl(alive = pidAlive) {
      try {
        const info = JSON.parse(readFileSync(hubFile, 'utf8')) as Partial<HubInfo>;
        return isNumber(info.pid) && isNumber(info.port) && alive(info.pid) ? `http://127.0.0.1:${info.port}/` : undefined;
      } catch {
        return undefined;
      }
    }
  };
}

/** `$DECIBOARD_HOME`, else `~/.deciboard`. */
export const defaultRegistry = (env: NodeJS.ProcessEnv = process.env): Registry => createRegistry(env.DECIBOARD_HOME || join(homedir(), '.deciboard'));
