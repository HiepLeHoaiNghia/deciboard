// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { type AnswersFile, answersFileOf, readyToSubmit, sanitizeAnswers } from '../board/answers-file';
import { sanitizeFeedback, sanitizeRevised } from '../core/feedback';
import type { Answers, Round } from '../core/round-types';
import { type Changed, trailEntries, type TrailEntry } from '../core/trail';

import { readAnswersFile, readSavedAnswers, writeAnswersFile } from './answers-io';
import { applyChanges, withLife } from './changes';
import { itemHashOf, partHashesOf } from './item-hash';

/** The answers a file holds, as `answersFileOf` takes them. */
export const answersOfSavedFile = (file: AnswersFile): Answers =>
  Object.fromEntries(file.answers.map((entry) => [entry.item, { answer: entry.answer, note: entry.note, timestamp: entry.timestamp }]));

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

/**
 * The file a board's save becomes. The board sends the answers and, when it knows them, the requests to revise and the revised marks;
 * a body without them keeps what the file has (an older board must not erase a request). A new request is stamped with the hash of the
 * item as it is now.
 */
export async function fileForSave(
  round: Round,
  answersPath: string,
  body: { answers: unknown; feedback?: unknown; revised?: unknown; changed?: unknown; submit?: boolean; unsend?: boolean },
  updatedAt: string
): Promise<AnswersFile> {
  const existing = await readAnswersFile(answersPath, round);
  // The requests were sent and the agent has not presented the round again (that rewrites the file as not submitted). Until then the file stands
  // as it is: nothing can be taken back or confirmed while the agent revises the round, even by a board that was open before and does not know.
  // The one way out is the person's "Undo send": the requests stay as drafts and the round is open again (it counts only for a sent round).
  const sentBefore = existing.status === 'revision-requested' && existing.submitted !== false;
  const unsend = sentBefore && body.unsend === true;
  if (sentBefore && !unsend) return existing;
  const sent = body.feedback === undefined ? (existing.feedback ?? []) : sanitizeFeedback(round, body.feedback);
  const items = new Map(round.items.map((item) => [item.id, item]));
  const feedback = sent.map((entry) => (entry.itemHash === undefined ? { ...entry, itemHash: itemHashOf(items.get(entry.item)!) } : entry));
  const revised = body.revised === undefined ? (existing.revised ?? []) : sanitizeRevised(round, body.revised);
  const answers = sanitizeAnswers(round, body.answers);
  // The board may take a mark away (by not listing it), never add one: what stays is what the file has and the board still lists.
  const listed = body.changed === undefined ? undefined : new Map(sanitizeChanged(body.changed).map((mark) => [mark.item, mark.parts]));
  const changed: Changed[] = (existing.changed ?? []).flatMap((mark) => {
    if (!answers[mark.item]) return [];
    if (!listed) return [mark];
    const parts = mark.parts.filter((part) => listed.get(mark.item)?.includes(part));
    return parts.length > 0 ? [{ item: mark.item, parts }] : [];
  });
  const trail = trailEntries(answersOfSavedFile(existing), answers, updatedAt);
  const history = [...(existing.history ?? []), ...trail];
  const fingerprints = Object.fromEntries(round.items.filter((item) => answers[item.id]).map((item) => [item.id, partHashesOf(item)]));
  const before = answersOfSavedFile(existing);
  const asked = (list: readonly { item: string; reasons: string[]; note: string }[]) => JSON.stringify(list.map((entry) => [entry.item, entry.reasons, entry.note]));
  const sameAnswers =
    asked(feedback) === asked(existing.feedback ?? []) &&
    round.items.every((item) => before[item.id]?.answer === answers[item.id]?.answer && (before[item.id]?.note ?? '') === (answers[item.id]?.note ?? ''));
  const extras = { feedback, revised, history, changed, fingerprints };
  // Complete: every item answered or asked to be revised, nothing in conflict, no changed mark pending. Only a complete round can be submitted.
  const complete = readyToSubmit(round, answers, { feedback, changed });
  // Submit counts only when asked for in this save. Changing an answer takes it back (the person looks again and submits again); a save that
  // changes no answer (a note on a request, "Keep my answer") leaves it as it was.
  const submitted = !unsend && complete && (body.submit === true || (sameAnswers && existing.submitted !== false));
  return withLife(answersFileOf(round, answers, updatedAt, { ...extras, submitted }), existing.lifecycle);
}

/** The marks a body lists: item ids with part names; anything else is ignored. */
function sanitizeChanged(value: unknown): Changed[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const mark = entry as { item?: unknown; parts?: unknown } | null;
    return typeof mark?.item === 'string' && Array.isArray(mark.parts) ? [{ item: mark.item, parts: mark.parts.filter((part): part is Changed['parts'][number] => part === 'question' || part === 'options' || part === 'diagram') }] : [];
  });
}
