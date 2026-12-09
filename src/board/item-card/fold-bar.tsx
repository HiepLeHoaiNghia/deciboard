// living-docs-exempt — this repo has no docs/features; docs/board-help.md is updated in the same change.
import { useMessages } from '../i18n';

import type { Folds } from './use-folds';

/** Two buttons above the cards: fold every card to one line (to see them all at a glance), or open every one. */
export function FoldBar({ folds, total }: { folds: Folds; total: number }) {
  const m = useMessages();
  if (total < 2) return null;
  return (
    <div className='rb-foldbar' role='group' aria-label={m.foldGroup}>
      <button type='button' className='rb-btn' disabled={folds.count >= total} onClick={folds.foldAll}>
        {m.foldAll}
      </button>
      <button type='button' className='rb-btn' disabled={folds.count === 0} onClick={folds.unfoldAll}>
        {m.unfoldAll}
      </button>
      <span className='rb-muted'>{m.foldCount(folds.count, total)}</span>
    </div>
  );
}
