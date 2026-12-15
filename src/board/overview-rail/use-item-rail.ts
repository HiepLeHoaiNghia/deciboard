import { useCallback, useEffect, useMemo, useState } from 'react';

import type { Feedback } from '../../core/feedback';
import type { Answers, Round } from '../../core/round-types';
import type { Changed } from '../../core/trail';
import { conflictsOf } from '../sections';

import { railItemsOf } from './rail-items';

const NONE: Changed[] = []; // living-docs-exempt — docs/item-rail.md

/**
 * The item rail's state: every item with its status, the item last pressed (or reached by key) and `select`, which makes an item current,
 * asks for its group to be opened (`openGroup`) and, once the card is drawn, scrolls it into view and puts the keyboard on it.
 */
export function useItemRail(round: Round, answers: Answers, openGroup: (groupId: string) => void, feedback: Feedback[] = [], changed: Changed[] = NONE) {
  const items = useMemo(() => railItemsOf(round, answers, conflictsOf(round, answers), feedback, changed), [round, answers, feedback, changed]);
  const [current, setCurrent] = useState<string | null>(null);
  const [jump, setJump] = useState(0);

  const select = useCallback(
    (id: string) => {
      const entry = items.find((candidate) => candidate.id === id);
      if (!entry) return;
      setCurrent(id);
      openGroup(entry.group);
      setJump((count) => count + 1);
    },
    [items, openGroup]
  );

  useEffect(() => {
    if (current === null || jump === 0) return undefined;
    const frame = requestAnimationFrame(() => {
      const card = [...document.querySelectorAll<HTMLElement>('[data-item]')].find((element) => element.dataset.item === current);
      card?.scrollIntoView?.({ block: 'nearest' });
      card?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [current, jump]);

  return { items, current, select };
}
