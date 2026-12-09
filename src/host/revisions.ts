// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { type AnswersFile, answersFileOf } from '../board/answers-file';
import { answersOfSavedFile, fileFromSave, type SaveBody, withLife } from '../board/save-file';
import type { Round } from '../core/round-types';
import { type TrailEntry } from '../core/trail';

import { readAnswersFile, readSavedAnswers, writeAnswersFile } from './answers-io';
import { applyChanges } from './changes';
import { itemHashOf, partHashesOf } from './item-hash';

/**
 * What a round that is presented again does to the requests in its answers file: a request whose item has changed since the person asked
 * (its `itemHash` no longer fits) is cleared and the item is marked `revised`; every answer stays. A request with no hash is never cleared.
 * `changed` says whether the file is different.
 */
export function applyRevisions(round: Round, file: AnswersFile, at?: string): { file: AnswersFile; changed: boolean } {
  const pending = file.feedback ?? [];
  const items = new Map(round.items.map((item) => [item.id, item]));
  const done = pending.filter((entry) => {
    const item = items.get(entry.item);
    return entry.itemHash !== undefined && item !== undefined && itemHashOf(item) !== entry.itemHash;
  });
  if (done.length === 0) return { file, changed: false };
  const cleared = new Set(done.map((entry) => entry.item));
  const feedback = pending.filter((entry) => !cleared.has(entry.item));
  const revised = [...new Set([...(file.revised ?? []), ...cleared])];
  const kept = Object.fromEntries(Object.entries(answersOfSavedFile(file)).filter(([id]) => !cleared.has(id)));
  // The answer that goes is a change like another: the trail says so (only when there is a time to say it with).
  const trail: TrailEntry[] = at ? file.answers.filter((entry) => cleared.has(entry.item)).map((entry) => ({ item: entry.item, from: entry.answer, to: null, at })) : [];
  const fingerprints = Object.fromEntries(Object.entries(file.fingerprints ?? {}).filter(([id]) => !cleared.has(id)));
  // A revised round is presented again: the person submits it again.
  const next = answersFileOf(round, kept, file.updatedAt, { feedback, revised, history: [...(file.history ?? []), ...trail], changed: file.changed, fingerprints, submitted: false });
  return { file: withLife(next, file.lifecycle), changed: true };
}

/** At start: if the round was presented again with an item changed, say so in the file before the board reads it. A file that is fine is left alone. */
export async function settleRevisions(round: Round, answersPath: string, at: string): Promise<void> {
  const read = await readAnswersFile(answersPath, round);
  const revised = applyRevisions(round, read, at);
  const changes = applyChanges(round, revised.file, at, await readSavedAnswers(answersPath, round));
  if (revised.changed || changes.changed) await writeAnswersFile(answersPath, changes.file);
}

/** The file a board's save becomes: the pure rules of `fileFromSave`, applied to the file on disk, with sha256 hashes of the items. */
export async function fileForSave(round: Round, answersPath: string, body: SaveBody, updatedAt: string): Promise<AnswersFile> {
  return fileFromSave(round, await readAnswersFile(answersPath, round), body, updatedAt, { item: itemHashOf, parts: partHashesOf });
}
