import { type AnswersFile, answersFileOf, answersOfFile } from '../board/answers-file';
import type { Answers, Round } from '../core/round-types';
import { type Changed, lifecycleOf, PARTS, type TrailEntry } from '../core/trail';

import { partHashesOf } from './item-hash';

/** The same file with its life worked out from the status it now has and the life it had. */
export const withLife = (file: AnswersFile, before: AnswersFile['lifecycle'] | undefined): AnswersFile => ({ ...file, lifecycle: lifecycleOf(before, file.status) });

/**
 * What presenting a round again does to an answers file. An answered item whose question, options or diagram is not what it was when the
 * person answered (the file keeps a hash of each) is marked `changed`, with the parts that changed; its answer stays, unless the option
 * that was chosen is gone, in which case the answer goes too and the trail says so (`to: null`). While an item is marked the round is
 * not answered: the person looks at it again, or keeps the answer. An item with no hash in the file is not guessed at. `changed` says
 * whether the file is different. `saved` is what the file held before the round's options were applied to it (`readSavedAnswers`): it is
 * where an answer to an option that is gone can still be seen.
 */
export function applyChanges(round: Round, file: AnswersFile, at: string, saved: Answers = {}): { file: AnswersFile; changed: boolean } {
  const prints = file.fingerprints ?? {};
  const answers = answersOfFile(round, file);
  const marks = new Map((file.changed ?? []).map((mark) => [mark.item, mark.parts]));
  const trail: TrailEntry[] = [];
  const gone = new Set<string>();
  let touched = false;
  for (const item of round.items) {
    const before = prints[item.id];
    const given = answers[item.id] ?? saved[item.id];
    if (!before || !given) continue;
    const now = partHashesOf(item);
    const parts = PARTS.filter((part) => now[part] !== before[part]);
    if (parts.length === 0) continue;
    const known = marks.get(item.id);
    const merged = PARTS.filter((part) => parts.includes(part) || known?.includes(part));
    if (!known || merged.length !== known.length) touched = true;
    marks.set(item.id, merged);
    if (!item.options.some((option) => option.value === given.answer)) {
      trail.push({ item: item.id, from: given.answer, to: null, at });
      gone.add(item.id);
      touched = true;
    }
  }
  if (!touched) return { file, changed: false };
  const kept = Object.fromEntries(Object.entries(answers).filter(([id]) => !gone.has(id)));
  const changed: Changed[] = round.items.flatMap((item) => (marks.has(item.id) ? [{ item: item.id, parts: marks.get(item.id) as Changed['parts'] }] : []));
  const fingerprints = Object.fromEntries(Object.entries(prints).filter(([id]) => !gone.has(id)));
  const next = answersFileOf(round, kept, file.updatedAt, { feedback: file.feedback, revised: file.revised, history: [...(file.history ?? []), ...trail], changed, fingerprints, submitted: false });
  return { file: withLife(next, file.lifecycle), changed: true };
}
