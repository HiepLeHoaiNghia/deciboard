import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { clampWidth, type Layout, loadLayout, moveWidth, type Preset, saveLayout, widthOf } from './layout';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function useLayout(roundId: string, sectionIds: string[], storage: Store | null) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<Layout>(() => loadLayout(storage, roundId, sectionIds));
  const [total, setTotal] = useState(() => window.innerWidth);
  const [dragging, setDragging] = useState(false);

  // The width the sidebar may take is a share of the board itself, so the board is measured (the window when there is no layout yet).
  useLayoutEffect(() => {
    const root = rootRef.current;
    const measure = () => setTotal(root?.clientWidth || window.innerWidth);
    measure();
    const observer = typeof ResizeObserver === 'undefined' || !root ? null : new ResizeObserver(measure);
    if (root) {
      observer?.observe(root);
    }
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => saveLayout(storage, roundId, layout), [storage, roundId, layout]);

  const width = widthOf(layout, total);
  const change = useCallback((next: Partial<Layout>) => setLayout((last) => ({ ...last, ...next })), []);

  return {
    rootRef,
    layout,
    width,
    total,
    dragging,
    setOpen: (open: boolean) => change({ open }),
    setHelp: (help: boolean) => change({ help }),
    setPreset: (preset: Preset) => change({ preset, px: null }),
    /** Opens the sidebar on a section (and the section itself). */
    openSection: (id: string) =>
      setLayout((last) => ({
        ...last,
        open: true,
        sections: last.sections.includes(id) ? last.sections : [...last.sections, id]
      })),
    setSection: (id: string, open: boolean) =>
      setLayout((last) => ({
        ...last,
        sections: open
          ? last.sections.includes(id)
            ? last.sections
            : [...last.sections, id]
          : last.sections.filter((s) => s !== id)
      })),
    key: (key: string) => {
      const next = moveWidth(width, key, total);
      if (next === null) {
        return false;
      }
      change({ px: next });
      return true;
    },
    /** Pointer drag on the divider: the sidebar's width is the distance from the pointer to the right edge of the board. */
    drag: (clientX: number) => {
      const right = rootRef.current?.getBoundingClientRect().right || total;
      change({ px: clampWidth(right - clientX, total) });
    },
    setDragging
  };
}
