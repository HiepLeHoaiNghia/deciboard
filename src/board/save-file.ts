// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md and docs/sharing.md are updated in the same change.
import { sanitizeFeedback, sanitizeRevised } from '../core/feedback';
import type { Answers, Item, Round } from '../core/round-types';
import { type Changed, type Fingerprint, lifecycleOf, trailEntries } from '../core/trail';

import { type AnswersFile, answersFileOf, readyToSubmit, sanitizeAnswers } from './answers-file';

/** What the board POSTs to save: the answers and, when it knows them, the requests to revise, the revised marks and the changed marks. */
export type SaveBody = { answers: unknown; feedback?: unknown; revised?: unknown; changed?: unknown; submit?: boolean; unsend?: boolean };

/** How an item and its parts are hashed (the host uses sha256 from Node); a standalone file has none, and then no hash is written. */
export type Hashes = { item: (item: Item) => string; parts: (item: Item) => Fingerprint };

/** The same file with its life worked out from the status it now has and the life it had. */
export const withLife = (file: AnswersFile, before: AnswersFile['lifecycle'] | undefined): AnswersFile => ({ ...file, lifecycle: lifecycleOf(before, file.status) });

/** The answers a file holds, as `answersFileOf` takes them. */
export const answersOfSavedFile = (file: AnswersFile): Answers =>
  Object.fromEntries(file.answers.map((entry) => [entry.item, { answer: entry.answer, note: entry.note, timestamp: entry.timestamp }]));

/** The marks a body lists: item ids with part names; anything else is ignored. */
function sanitizeChanged(value: unknown): Changed[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const mark = entry as { item?: unknown; parts?: unknown } | null;
    return typeof mark?.item === 'string' && Array.isArray(mark.parts) ? [{ item: mark.item, parts: mark.parts.filter((part): part is Changed['parts'][number] => part === 'question' || part === 'options' || part === 'diagram') }] : [];
  });
}

/**
 * The file a board's save becomes, from the file as it was. The board sends the answers and, when it knows them, the requests to revise and
 * the revised marks; a body without them keeps what the file has (an older board must not erase a request). A new request is stamped with
 * the hash of the item as it is now, when there are hashes.
 */
export function fileFromSave(round: Round, existing: AnswersFile, body: SaveBody, updatedAt: string, hashes?: Hashes): AnswersFile {
  // The requests were sent and the agent has not presented the round again (that rewrites the file as not submitted). Until then the file stands
  // as it is: nothing can be taken back or confirmed while the agent revises the round, even by a board that was open before and does not know.
  // The one way out is the person's "Undo send": the requests stay as drafts and the round is open again (it counts only for a sent round).
  const sentBefore = existing.status === 'revision-requested' && existing.submitted !== false;
  const unsend = sentBefore && body.unsend === true;
  if (sentBefore && !unsend) return existing;
  const sent = body.feedback === undefined ? (existing.feedback ?? []) : sanitizeFeedback(round, body.feedback);
  const items = new Map(round.items.map((item) => [item.id, item]));
  const feedback = sent.map((entry) => (entry.itemHash === undefined && hashes ? { ...entry, itemHash: hashes.item(items.get(entry.item)!) } : entry));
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
  const fingerprints = hashes ? Object.fromEntries(round.items.filter((item) => answers[item.id]).map((item) => [item.id, hashes.parts(item)])) : {};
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
