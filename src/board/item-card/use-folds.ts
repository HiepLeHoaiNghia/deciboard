// living-docs-exempt — this repo has no docs/features; docs/board-help.md is updated in the same change.
import { useCallback, useMemo, useState } from 'react';

import type { Answers, Round } from '../../core/round-types';

export type Folds = {
  folded: (id: string) => boolean;
  toggle: (id: string) => void;
  /** Opens a card (the item rail points at it). */
  unfold: (id: string) => void;
  foldAll: () => void;
  unfoldAll: () => void;
  /** How many cards are folded now. */
  count: number;
};

/**
 * Which cards are folded to one line. When the board opens, the answered ones are, so a long round is a short list of what is left; a card
 * with a request to revise stays open (it asks to be looked at). A card the person answers now is not folded under their hand: it stays as it is.
 */
export function useFolds(round: Round, answers: Answers, keepOpen: readonly string[] = []): Folds {
  const [folded, setFolded] = useState<Set<string>>(() => new Set(round.items.filter((item) => answers[item.id] && !keepOpen.includes(item.id)).map((item) => item.id)));
  const toggle = useCallback((id: string) => setFolded((now) => (now.has(id) ? new Set([...now].filter((one) => one !== id)) : new Set([...now, id]))), []);
  const unfold = useCallback((id: string) => setFolded((now) => (now.has(id) ? new Set([...now].filter((one) => one !== id)) : now)), []);
  const foldAll = useCallback(() => setFolded(new Set(round.items.map((item) => item.id))), [round]);
  const unfoldAll = useCallback(() => setFolded(new Set()), []);
  return useMemo(() => ({ folded: (id: string) => folded.has(id), toggle, unfold, foldAll, unfoldAll, count: folded.size }), [folded, toggle, unfold, foldAll, unfoldAll]);
}
