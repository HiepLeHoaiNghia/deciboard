import { type CSSProperties, useEffect, useRef, useState } from 'react';

import { type FontSize, FONT_SIZES, readFont, saveFont } from './font-size';
import { compareWidth } from './layout';
import { usePanelScroll } from './panel-scroll';
import { useLayout } from './use-layout';

/** `localStorage`, or `null` where the browser refuses it. */
export function defaultStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The layout of the whole board in one place: width and collapsed state (remembered in `storage`), where the sidebar is scrolled, the
 * size variables of the root element, and the focus that follows a collapse or an open.
 */
export function useBoardLayout(
  roundId: string,
  sectionIds: string[],
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  /** A diagram compare is open: the stage gets the room of the "wide page" preset, without touching the width the person chose. */
  compareWide = false
) {
  const base = useLayout(roundId, sectionIds, storage);
  const layout = { ...base, width: compareWide ? compareWidth(base.width, base.total) : base.width };
  const scrollRef = usePanelScroll(roundId, storage, layout.layout.open);
  const first = useRef(true);
  const [font, setFontState] = useState<FontSize>(() => readFont(storage));
  const setFont = (next: FontSize) => {
    setFontState(next);
    saveFont(storage, next);
  };

  // Collapsing or opening moves the focus to the button that now stands in its place, so the keyboard is never left on nothing.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    document
      .querySelector<HTMLElement>(layout.layout.open ? '[data-focus="collapse"]' : '[data-focus="rail"]')
      ?.focus();
  }, [layout.layout.open]);

  const vars = {
    '--rb-w': `${layout.width}px`,
    '--rb-fs': `${FONT_SIZES[font]}px`
  } as CSSProperties;
  return { ...layout, scrollRef, vars, font, setFont };
}
