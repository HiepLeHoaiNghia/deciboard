// Only node built-ins and the answers file type, like the registry.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { AnswersFile } from '../board/answers-file';
import type { Round } from '../core/round-types';

import { dayOf, digestOf, folders, idParts, type Meta, readJson, revisionFolder, revisionsIn, safe } from './files';
import { matches } from './search';

/** What `list` knows of one record: the latest revision, and how many there are. */
export interface HistoryRecord {
  /** `<project>/<date>-<round id>`: what `show` and `purge` take. */
  id: string;
  project: string;
  roundId: string;
  title: string;
  /** The day the round was first answered. */
  date: string;
  revisions: number;
  /** When the latest revision was answered. */
  answeredAt: string;
  /** The id of the round this one replaces (`meta.supersedes` of the round), when it names one. */
  supersedes?: string;
  /** The record of a newer round of the same project that names this one's round in `meta.supersedes`. */
  supersededBy?: string;
}

export interface Revision {
  record: HistoryRecord;
  revision: number;
  round: Round;
  answers: AnswersFile;
}

export type RecordResult = { wrote: true; id: string; revision: number } | { wrote: false; reason: 'not-answered' | 'unchanged' };

export interface RecordInput {
  round: Round;
  file: AnswersFile;
  /** The project the round belongs to; made safe to use as a folder name. */
  project: string;
  /** ISO 8601 time of the save. */
  now: string;
}

export interface ListFilter {
  project?: string;
  /** Case-insensitive text in a question, a reason, an option label or a note. */
  search?: string;
  /** `YYYY-MM-DD`: records whose latest answer is from that day or later. */
  since?: string;
}

export interface History {
  /** `<home>/history` */
  dir: string;
  recordAnswered: (input: RecordInput) => RecordResult;
  list: (filter?: ListFilter) => HistoryRecord[];
  show: (id: string, revision?: number) => Revision | undefined;
  /** Records whose latest answer is older than `ms` before `now`. */
  olderThan: (ms: number, now: number) => HistoryRecord[];
  /** Deletes the records with these ids (only well-formed ids of records that exist); returns the ones it deleted. */
  remove: (ids: string[]) => string[];
}

export function createHistory(home: string): History {
  const dir = join(home, 'history');

  const recordOf = (project: string, name: string): HistoryRecord | undefined => {
    const folder = join(dir, project, name);
    const first = readJson<Meta>(join(folder, 'meta.json'));
    if (!first) return undefined;
    const numbers = revisionsIn(folder);
    const latest = readJson<Meta>(join(revisionFolder(folder, numbers[numbers.length - 1]), 'meta.json')) ?? first;
    const replaces = (latest.meta as { supersedes?: unknown } | undefined)?.supersedes;
    return { id: `${project}/${name}`, project, roundId: first.roundId, title: first.title, date: first.date, revisions: numbers.length, answeredAt: latest.answeredAt, ...(typeof replaces === 'string' ? { supersedes: replaces } : {}) };
  };

  /** Every record, with the older ones that a newer round of the same project names marked as superseded (the newest such record wins). */
  const all = (): HistoryRecord[] => {
    const found = folders(dir)
      .flatMap((project) => folders(join(dir, project)).map((name) => recordOf(project, name)))
      .filter((record): record is HistoryRecord => record !== undefined);
    const newest = [...found].sort((a, b) => b.answeredAt.localeCompare(a.answeredAt));
    return found.map((record) => {
      const by = newest.find((other) => other.project === record.project && other.supersedes === record.roundId && other.id !== record.id);
      return by ? { ...record, supersededBy: by.id } : record;
    });
  };

  /** Writes the three files into a new folder beside its destination, then renames it into place: a record is whole or absent. */
  const place = (target: string, round: Round, file: AnswersFile, meta: Meta): void => {
    const parent = join(target, '..');
    mkdirSync(parent, { recursive: true, mode: 0o700 });
    const temp = join(parent, `.tmp-${randomBytes(4).toString('hex')}`);
    try {
      mkdirSync(temp, { mode: 0o700 });
      writeFileSync(join(temp, 'round.json'), `${JSON.stringify(round, null, 2)}\n`);
      writeFileSync(join(temp, 'answers.json'), `${JSON.stringify(file, null, 2)}\n`);
      writeFileSync(join(temp, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
      renameSync(temp, target);
    } catch (error) {
      rmSync(temp, { recursive: true, force: true });
      throw error;
    }
  };

  const recordAnswered = ({ round, file, project, now }: RecordInput): RecordResult => {
    if (file.status !== 'answered') return { wrote: false, reason: 'not-answered' };
    const name = safe(project, 'unknown');
    const projectDir = join(dir, name);
    const digest = digestOf(file);
    // The record of this round: same project, same id, same title; the most recent when there are several.
    const existing = folders(projectDir)
      .map((folder) => ({ folder, meta: readJson<Meta>(join(projectDir, folder, 'meta.json')) }))
      .filter((entry): entry is { folder: string; meta: Meta } => entry.meta !== undefined && entry.meta.roundId === round.id && entry.meta.title === round.title)
      .sort((a, b) => b.meta.date.localeCompare(a.meta.date))[0];

    const answeredAt = now;
    const meta = (id: string, date: string, revision: number): Meta => ({
      id,
      project: name,
      roundId: round.id,
      title: round.title,
      date,
      revision,
      answeredAt,
      recordedAt: now,
      answersDigest: digest,
      meta: round.meta
    });

    if (existing) {
      const folder = join(projectDir, existing.folder);
      const numbers = revisionsIn(folder);
      const last = numbers[numbers.length - 1];
      const latest = readJson<Meta>(join(revisionFolder(folder, last), 'meta.json'));
      if (latest?.answersDigest === digest) return { wrote: false, reason: 'unchanged' };
      const next = last + 1;
      place(join(folder, `r${next}`), round, file, meta(`${name}/${existing.folder}`, existing.meta.date, next));
      return { wrote: true, id: `${name}/${existing.folder}`, revision: next };
    }

    const date = dayOf(answeredAt);
    const base = `${date}-${safe(round.id, 'round')}`;
    let folder = base;
    for (let n = 2; existsSync(join(projectDir, folder)); n += 1) folder = `${base}-${n}`;
    place(join(projectDir, folder), round, file, meta(`${name}/${folder}`, date, 1));
    return { wrote: true, id: `${name}/${folder}`, revision: 1 };
  };

  const show = (id: string, revision?: number): Revision | undefined => {
    const parts = idParts(id);
    if (!parts) return undefined;
    const record = recordOf(parts[0], parts[1]);
    if (!record) return undefined;
    const folder = join(dir, parts[0], parts[1]);
    const numbers = revisionsIn(folder);
    const wanted = revision ?? numbers[numbers.length - 1];
    if (!numbers.includes(wanted)) return undefined;
    const there = revisionFolder(folder, wanted);
    const round = readJson<Round>(join(there, 'round.json'));
    const answers = readJson<AnswersFile>(join(there, 'answers.json'));
    return round && answers ? { record, revision: wanted, round, answers } : undefined;
  };

  const list = (filter: ListFilter = {}): HistoryRecord[] => {
    const text = filter.search?.trim() ?? '';
    return all()
      .filter((record) => (filter.project === undefined ? true : record.project === filter.project))
      .filter((record) => (filter.since === undefined ? true : record.answeredAt.slice(0, 10) >= filter.since))
      .filter((record) => {
        if (text === '') return true;
        const found = show(record.id);
        return found ? matches(found.round, found.answers, text) : false;
      })
      .sort((a, b) => b.answeredAt.localeCompare(a.answeredAt) || a.id.localeCompare(b.id));
  };

  const olderThan = (ms: number, now: number): HistoryRecord[] => all().filter((record) => Date.parse(record.answeredAt) < now - ms).sort((a, b) => a.answeredAt.localeCompare(b.answeredAt));

  const remove = (ids: string[]): string[] =>
    ids.filter((id) => {
      const parts = idParts(id);
      const folder = parts ? join(dir, parts[0], parts[1]) : undefined;
      if (!folder || !existsSync(folder) || !statSync(folder).isDirectory()) return false;
      rmSync(folder, { recursive: true, force: true });
      return true;
    });

  return { dir, recordAnswered, list, show, olderThan, remove };
}

/** `$DECIBOARD_HOME`, else `~/.deciboard`, like the registry. */
export const defaultHistory = (env: NodeJS.ProcessEnv = process.env): History => createHistory(env.DECIBOARD_HOME || join(homedir(), '.deciboard'));
