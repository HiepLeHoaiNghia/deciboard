import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NARROW_QUERY, useNarrow } from './use-narrow';

type Listener = (event: { matches: boolean }) => void;

function fakeMedia(matches: boolean) {
  const listeners = new Set<Listener>();
  const list = {
    matches,
    media: '',
    addEventListener: (_: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_: string, listener: Listener) => listeners.delete(listener)
  };
  const asked: string[] = [];
  window.matchMedia = ((query: string) => {
    asked.push(query);
    return list;
  }) as unknown as typeof window.matchMedia;
  return {
    asked,
    listeners,
    change: (next: boolean) => {
      list.matches = next;
      for (const listener of listeners) listener({ matches: next });
    }
  };
}

describe('useNarrow', () => {
  const original = window.matchMedia;
  afterEach(() => {
    window.matchMedia = original;
    vi.restoreAllMocks();
  });

  it('N1: it asks for a window below 900 px and answers what the browser says now', () => {
    const media = fakeMedia(true);
    const { result } = renderHook(() => useNarrow());
    expect(NARROW_QUERY).toBe('(max-width: 899px)');
    expect(media.asked).toContain(NARROW_QUERY);
    expect(result.current).toBe(true);
  });

  it('N1: it follows the window when it is resized, and stops listening when it goes away', () => {
    const media = fakeMedia(false);
    const { result, unmount } = renderHook(() => useNarrow());
    expect(result.current).toBe(false);
    act(() => media.change(true));
    expect(result.current).toBe(true);
    act(() => media.change(false));
    expect(result.current).toBe(false);
    unmount();
    expect(media.listeners.size).toBe(0);
  });

  it('N1: a browser without matchMedia counts as wide', () => {
    // @ts-expect-error jsdom has no matchMedia; this removes it on purpose
    window.matchMedia = undefined;
    const { result } = renderHook(() => useNarrow());
    expect(result.current).toBe(false);
  });
});
