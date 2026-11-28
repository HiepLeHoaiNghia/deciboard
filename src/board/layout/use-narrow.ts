import { useEffect, useState } from 'react';

/** Below 900 px. `layout.css` has the same number in its `@media`. */
export const NARROW_QUERY = '(max-width: 899px)';

const media = (): MediaQueryList | null => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(NARROW_QUERY) : null);

/** Whether the window is narrow now, and when it changes. A browser without `matchMedia` counts as wide. */
export function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => media()?.matches ?? false);
  useEffect(() => {
    const list = media();
    if (!list) return undefined;
    setNarrow(list.matches);
    const onChange = (event: { matches: boolean }) => setNarrow(event.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

/**
 * On a narrow window the page (or diagram) is behind a toggle that starts closed, so the first card stays in view; it opens by itself
 * when the person presses Show me, because that is where Show me shows. On a wide window the stage is always there.
 */
export function useStageToggle(show: unknown) {
  const narrow = useNarrow();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (show) setOpen(true);
  }, [show]);
  return { narrow, open: narrow && open, toggle: () => setOpen((now) => !now) };
}
