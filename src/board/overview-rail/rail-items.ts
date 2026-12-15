import type { Feedback } from '../../core/feedback';
import type { Answers, Round } from '../../core/round-types';
import type { Changed } from '../../core/trail';

/** Where an item stands. `revision`: the person asked for it to be revised (its answer is kept). `changed`: it has an answer, but the question, the options or the diagram changed since it was given and the person has not yet pressed Keep my answer. */
export type RailStatus = 'unanswered' | 'answered' | 'conflict' | 'revision' | 'changed';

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
 * answer cannot stand beside another (`conflicts` is `conflictsOf`), else `unanswered` when it has no answer, else `changed` when it
 * changed since it was answered (`changed` is what the host reports), else `answered`. living-docs-exempt — docs/item-rail.md
 */
export function railItemsOf(round: Round, answers: Answers, conflicts: Record<string, string[]>, feedback: Feedback[] = [], changed: Changed[] = []): RailItem[] {
  const asked = new Set(feedback.map((entry) => entry.item));
  const moved = new Set(changed.map((entry) => entry.item));
  const statusOf = (id: string): RailStatus => {
    if (asked.has(id)) return 'revision';
    if ((conflicts[id]?.length ?? 0) > 0) return 'conflict';
    if (!answers[id]) return 'unanswered';
    return moved.has(id) ? 'changed' : 'answered';
  };
  return round.items.map((item) => ({ id: item.id, title: item.question, group: item.group, status: statusOf(item.id) }));
}
