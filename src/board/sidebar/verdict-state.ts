// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import type { Round } from '../../core/round-types';
import type { Snapshot } from '../../core/store';

/** How many decisions stand, carry a note, or are asked to be revised (and how many of those give no reason). */
export function tallyOf(round: Round, answers: Snapshot['answers'], list: readonly { item: string; reasons: string[] }[]) {
  const tally = { decided: 0, notes: 0, changes: 0, noReason: 0 };
  for (const item of round.items) {
    const request = list.find((entry) => entry.item === item.id);
    if (request) {
      tally.changes += 1;
      if (request.reasons.length === 0) tally.noReason += 1;
    } else if (answers[item.id]) {
      if (answers[item.id].note.trim()) tally.notes += 1;
      else tally.decided += 1;
    }
  }
  return tally;
}
