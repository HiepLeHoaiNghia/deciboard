import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AnswersFile } from '../board/answers-file';

/** The `meta.json` of one revision of a record. */
export interface Meta {
  id: string;
  project: string;
  roundId: string;
  title: string;
  date: string;
  revision: number;
  answeredAt: string;
  recordedAt: string;
  answersDigest: string;
  meta?: unknown;
}

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const REVISION_FOLDER = /^r(\d+)$/;

/** A name that is safe as one folder: no slash, no leading dot, never empty. */
export const safe = (text: string, fallback: string): string => {
  const name = text.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '');
  return name === '' ? fallback : name;
};

/** `a/b` where each part is one safe name: nothing that can climb out of the history folder. */
export const idParts = (id: string): [string, string] | undefined => {
  const parts = id.split('/');
  return parts.length === 2 && parts.every((part) => SEGMENT.test(part) && !part.includes('..')) ? [parts[0], parts[1]] : undefined;
};

export const readJson = <T>(path: string): T | undefined => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return undefined;
  }
};

export const digestOf = (file: AnswersFile): string =>
  createHash('sha256')
    .update(JSON.stringify([...file.answers].map((entry) => [entry.item, entry.answer, entry.note]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))))
    .digest('hex');

export const dayOf = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : new Date().toISOString().slice(0, 10));

export const folders = (dir: string): string[] => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name);
  } catch {
    return [];
  }
};

/** The numbers of the revisions of a record folder: 1 is the folder itself, n ≥ 2 is `r<n>/`. */
export const revisionsIn = (folder: string): number[] => [1, ...folders(folder).flatMap((name) => (REVISION_FOLDER.test(name) ? [Number(REVISION_FOLDER.exec(name)?.[1])] : []))].sort((a, b) => a - b);
export const revisionFolder = (folder: string, revision: number): string => (revision === 1 ? folder : join(folder, `r${revision}`));
