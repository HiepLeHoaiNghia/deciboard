// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { Round } from './round-types';

/** The items a file cannot show whole: one that changes a page (`ops`) or points at one (`target`) needs the page the board is beside. */
export const needsPage = (round: Round): string[] =>
  round.items.filter((item) => item.target !== undefined || item.options.some((option) => (option.ops?.length ?? 0) > 0)).map((item) => item.id);
