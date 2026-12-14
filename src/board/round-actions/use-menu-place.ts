// living-docs-exempt — this repo has no docs/features; docs/board-help.md is updated in the same change.
import { type KeyboardEvent, type PointerEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react';

import { type Box, clampOffset, type MenuPlace, readPlace, savePlace } from './menu-place';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const STEP = 16;
const MARGIN = 4;
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * Where the floating menu is, and how it is moved: by dragging its handle, or with the arrow keys on it (Shift for a bigger step, Home to put
 * it back). It always stays inside the page under review (inside the window, on a narrow one), and the place is remembered by the browser.
 */
export function useMenuPlace(storage: Store | null, anchor: RefObject<HTMLElement | null>, bar: RefObject<HTMLElement | null>) {
  // Only a phone starts folded (up to 599 px); a tablet has the room and keeps the menu open. living-docs-exempt — issue #20
  const [place, setPlace] = useState<MenuPlace>(() => readPlace(storage, window.matchMedia?.('(max-width: 599px)').matches ?? false));
  const [dragging, setDragging] = useState(false);
  const latest = useRef(place);
  latest.current = place;
  const drag = useRef<{ x0: number; y0: number; x: number; y: number } | null>(null);

  /** The room the menu has: the page under review (up to the edge it shares with the sidebar), or the window when the board is one column. */
  const room = useCallback((): Box => {
    const edge = anchor.current?.getBoundingClientRect().right ?? window.innerWidth;
    const narrow = window.matchMedia?.('(max-width: 899px)').matches ?? false;
    return { left: MARGIN, top: MARGIN, right: narrow ? window.innerWidth - MARGIN : Math.min(edge, window.innerWidth) - MARGIN, bottom: window.innerHeight - MARGIN };
  }, [anchor]);

  const fit = useCallback(
    (wanted: { x: number; y: number }, current: { x: number; y: number }) => {
      const box = bar.current?.getBoundingClientRect();
      return box ? clampOffset(wanted, box, current, room()) : wanted;
    },
    [bar, room]
  );

  const move = (next: MenuPlace) => {
    latest.current = next;
    // At once, not at the next render: the next measure (the next pointer move) must see where the menu is now.
    if (bar.current) bar.current.style.transform = `translate(${next.x}px, ${next.y}px)`;
    setPlace(next);
  };
  const keep = () => savePlace(storage, latest.current);

  // A window that shrinks, or a place saved on a bigger screen, must not leave the menu out of reach.
  useEffect(() => {
    const again = () => {
      const now = latest.current;
      const inside = fit(now, now);
      if (inside.x !== now.x || inside.y !== now.y) {
        move({ ...now, ...inside });
        savePlace(storage, latest.current);
      }
    };
    again();
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
    // `move` and `savePlace` only read refs and the store
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, storage]);

  const grip = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drag.current = { x0: event.clientX, y0: event.clientY, x: latest.current.x, y: latest.current.y };
      setDragging(true);
      event.preventDefault();
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const from = drag.current;
      if (!from) return;
      const now = latest.current;
      move({ ...now, ...fit({ x: from.x + event.clientX - from.x0, y: from.y + event.clientY - from.y0 }, now) });
    },
    onPointerUp: () => {
      if (!drag.current) return;
      drag.current = null;
      setDragging(false);
      keep();
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const now = latest.current;
      if (event.key === 'Home') {
        move({ ...now, x: 0, y: 0 });
      } else if (KEYS[event.key]) {
        const [dx, dy] = KEYS[event.key];
        const step = event.shiftKey ? STEP * 4 : STEP;
        move({ ...now, ...fit({ x: now.x + dx * step, y: now.y + dy * step }, now) });
      } else {
        return;
      }
      event.preventDefault();
      keep();
    },
    /** Double press: back to where the menu started. */
    onDoubleClick: () => {
      move({ ...latest.current, x: 0, y: 0 });
      keep();
    }
  };

  const fold = () => {
    move({ ...latest.current, folded: !latest.current.folded });
    keep();
  };

  return { place, dragging, grip, fold };
}
