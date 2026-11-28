import type { Feedback } from '../../core/feedback';
import type { Answers, Round } from '../../core/round-types';

/** Where an item stands. `revision`: the person asked for it to be revised (its answer is kept). */
export type RailStatus = 'unanswered' | 'answered' | 'conflict' | 'revision';

export type RailItem = {
  id: string;
  /** The question: the rail cuts it to fit and keeps the whole text as a tooltip. */
  title: string;
  /** The group the item is in, so that pressing it can open that group. */
  group: string;
  status: RailStatus;
};

/**
 * Every item of the round, in its order, with a status: `revision` when the person asked for it to be revised, else `conflict` when its
 * answer cannot stand beside another (`conflicts` is `conflictsOf`), else `answered` when it has an answer, else `unanswered`.
 */
export function railItemsOf(round: Round, answers: Answers, conflicts: Record<string, string[]>, feedback: Feedback[] = []): RailItem[] {
  const asked = new Set(feedback.map((entry) => entry.item));
  return round.items.map((item) => ({
    id: item.id,
    title: item.question,
    group: item.group,
    status: asked.has(item.id) ? 'revision' : (conflicts[item.id]?.length ?? 0) > 0 ? 'conflict' : answers[item.id] ? 'answered' : 'unanswered'
  }));
}
