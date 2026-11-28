import { useEffect, useLayoutEffect, useRef } from 'react';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** A pause after the last scroll event before the position is written: a drag of the scrollbar is one write, not hundreds. */
const PAUSE_MS = 150;

const keyOf = (roundId: string) => `review-board-scroll-${roundId}`;

function readTop(storage: Store | null, roundId: string): number {
  try {
    const top = Number(JSON.parse(storage?.getItem(keyOf(roundId)) ?? 'null'));
    return Number.isFinite(top) && top > 0 ? top : 0;
  } catch {
    return 0;
  }
}

/**
 * Keeps how far the sidebar's scroll area is scrolled, per round, in the same storage as the layout. The element is the one the
 * returned ref is put on. Collapsed (`enabled` false) the element is hidden and reads 0: nothing is written then, and the saved
 * place is put back when the sidebar opens again. `null` storage remembers nothing.
 */
export function usePanelScroll(roundId: string, storage: Store | null, enabled: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  const on = useRef(enabled);
  on.current = enabled;

  useLayoutEffect(() => {
    if (enabled && ref.current) {
      ref.current.scrollTop = readTop(storage, roundId);
    }
  }, [roundId, storage, enabled]);

  useEffect(() => {
    const element = ref.current;
    if (!element || !storage) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const write = () => {
      timer = undefined;
      if (!on.current) {
        return;
      }
      try {
        storage.setItem(keyOf(roundId), JSON.stringify(Math.round(element.scrollTop)));
      } catch {
        // A blocked storage only means the next visit starts at the top.
      }
    };
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(write, PAUSE_MS);
    };
    const onHide = () => {
      clearTimeout(timer);
      write();
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', onHide);
    return () => {
      element.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', onHide);
      if (timer !== undefined) {
        clearTimeout(timer);
        write();
      }
    };
  }, [roundId, storage]);

  return ref;
}
