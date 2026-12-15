// living-docs-exempt — this repo has no docs/features; docs/round-quality.md is updated in the same change. plan-exempt — a small part of issue 15
import { fidelityOf } from './fidelity';
import type { LintRule } from './round-lint';

export const FIDELITY_RULES: readonly LintRule[] = [
  {
    id: 'fidelity-missing',
    describe: 'a ui item does not say whether its picture is the real app or a sketch ("fidelity")',
    check: (round) =>
      round.items.flatMap((item, index) =>
        item.kind === 'ui' && item.target !== 'none' && fidelityOf(round, item) === undefined
          ? [
              {
                path: `items[${index}]`,
                message: `Item ${item.id} is a ui decision and does not say how faithful its picture is, so the person cannot tell whether they see the app or a drawing of it.`,
                fix: 'Set "fidelity": "real" (on the item or the round) when you present it with --target on the running app, or "sketch" when the picture is an approximation: the board then says so.'
              }
            ]
          : []
      )
  }
];
