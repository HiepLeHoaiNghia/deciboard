// plan: projects/deciboard/plans/share-link (P2). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export type ShareAccess = 'answer' | 'view';
/** When a link stops working by itself: never, after a number of days, or once the round is submitted. */
export type ShareExpiry = { kind: 'never' } | { kind: 'days'; days: number } | { kind: 'submit' };

/** What is kept about one link. The token itself is never kept: only its SHA-256, so a stolen file opens nothing. */
export interface ShareRecord {
  id: string;
  /** SHA-256 of the token, hex. */
  hash: string;
  roundId: string;
  access: ShareAccess;
  expiry: ShareExpiry;
  createdAt: number;
  revokedAt?: number;
  /** Set when the round was submitted through this link, for `expiry: submit`. */
  submittedAt?: number;
  opened: number;
  lastOpenedAt?: number;
}

export interface CreatedShare {
  record: ShareRecord;
  /** Shown once, now: the token is not recoverable afterwards. */
  token: string;
}

export type ShareCheck = { ok: true; record: ShareRecord } | { ok: false; reason: 'unknown' | 'revoked' | 'expired' | 'other-round' };

export interface ShareStore {
  create: (input: { roundId: string; access?: ShareAccess; expiry?: ShareExpiry }) => CreatedShare;
  /** Looks a token up; `touch` counts the opening. A token of another round never opens this one. */
  check: (token: string, roundId: string, options?: { touch?: boolean }) => ShareCheck;
  list: (roundId?: string) => ShareRecord[];
  revoke: (id: string) => boolean;
  /** A new token in place of the old one, with the same settings; the old one stops at once. */
  regenerate: (id: string) => CreatedShare | undefined;
  markSubmitted: (id: string) => void;
  /** Changes who may do what with a link that is still open; a new expiry counts from now. */
  configure: (id: string, settings: { access?: ShareAccess; expiry?: ShareExpiry }) => ShareRecord | undefined;
}

const hashOf = (token: string): string => createHash('sha256').update(token).digest('hex');
const DAY_MS = 86_400_000;

const sameHash = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function isExpired(record: ShareRecord, now: number): boolean {
  const { expiry } = record;
  const byKind: Record<ShareExpiry['kind'], boolean> = {
    never: false,
    days: expiry.kind === 'days' && now > record.createdAt + expiry.days * DAY_MS,
    submit: record.submittedAt !== undefined
  };
  return byKind[expiry.kind];
}

/** Whether the link opens now, was stopped by the person, or ran out by itself. */
export type ShareState = 'active' | 'revoked' | 'expired';
export function shareState(record: ShareRecord, now: number = Date.now()): ShareState {
  if (record.revokedAt !== undefined) return 'revoked';
  return isExpired(record, now) ? 'expired' : 'active';
}

/**
 * The links of this machine, in one file (`shares.json`, owner-only) next to the registry. Writes go through a temp file and a rename,
 * so a reader never sees half a file. Only node built-ins.
 */
export function createShareStore(dir: string, now: () => number = Date.now): ShareStore {
  const file = join(dir, 'shares.json');

  const read = (): ShareRecord[] => {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
      return Array.isArray(parsed) ? (parsed as ShareRecord[]) : [];
    } catch {
      return [];
    }
  };
  const write = (records: ShareRecord[]): void => {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    writeFileSync(temp, `${JSON.stringify(records, null, 2)}\n`, { mode: 0o600 });
    renameSync(temp, file);
    chmodSync(file, 0o600);
  };
  const update = (id: string, change: (record: ShareRecord) => ShareRecord): ShareRecord | undefined => {
    const records = read();
    const at = records.findIndex((record) => record.id === id);
    if (at < 0) return undefined;
    records[at] = change(records[at]);
    write(records);
    return records[at];
  };
  const mint = (input: { roundId: string; access: ShareAccess; expiry: ShareExpiry }): CreatedShare => {
    const token = randomBytes(16).toString('base64url');
    const record: ShareRecord = { id: randomBytes(6).toString('hex'), hash: hashOf(token), ...input, createdAt: now(), opened: 0 };
    write([...read(), record]);
    return { record, token };
  };

  return {
    create: ({ roundId, access = 'answer', expiry = { kind: 'never' } }) => mint({ roundId, access, expiry }),
    check: (token, roundId, options = {}) => {
      const hash = hashOf(token);
      const record = read().find((candidate) => sameHash(candidate.hash, hash));
      if (!record) return { ok: false, reason: 'unknown' };
      if (record.revokedAt !== undefined) return { ok: false, reason: 'revoked' };
      if (isExpired(record, now())) return { ok: false, reason: 'expired' };
      if (record.roundId !== roundId) return { ok: false, reason: 'other-round' };
      if (!options.touch) return { ok: true, record };
      const touched = update(record.id, (current) => ({ ...current, opened: current.opened + 1, lastOpenedAt: now() }));
      return { ok: true, record: touched ?? record };
    },
    list: (roundId) => read().filter((record) => roundId === undefined || record.roundId === roundId),
    revoke: (id) => {
      const record = read().find((candidate) => candidate.id === id);
      if (!record || record.revokedAt !== undefined) return false;
      update(id, (current) => ({ ...current, revokedAt: now() }));
      return true;
    },
    regenerate: (id) => {
      const old = read().find((candidate) => candidate.id === id);
      if (!old || old.revokedAt !== undefined) return undefined;
      update(id, (current) => ({ ...current, revokedAt: now() }));
      return mint({ roundId: old.roundId, access: old.access, expiry: old.expiry });
    },
    markSubmitted: (id) => void update(id, (current) => ({ ...current, submittedAt: now() })),
    configure: (id, settings) => {
      const record = read().find((candidate) => candidate.id === id);
      if (!record || record.revokedAt !== undefined) return undefined;
      return update(id, (current) => ({ ...current, ...(settings.access ? { access: settings.access } : {}), ...(settings.expiry ? { expiry: settings.expiry, createdAt: now() } : {}) }));
    }
  };
}

/** `$DECIBOARD_HOME`, else `~/.deciboard`, as for the registry. */
export const defaultShareStore = (env: NodeJS.ProcessEnv = process.env): ShareStore => createShareStore(env.DECIBOARD_HOME || join(homedir(), '.deciboard'));
