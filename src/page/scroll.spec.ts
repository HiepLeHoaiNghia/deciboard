import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keepScroll, SCROLL_KEY } from './scroll';

type Saved = { address: string; x: number; y: number };

/** jsdom has no layout: the page is `height` px tall in a window `view` px tall, and it reports the scroll it was last set to. */
function layout(height: number, view = 600) {
  let at = { x: 0, y: 0 };
  Object.defineProperty(document.documentElement, 'scrollHeight', { value: height, configurable: true });
  Object.defineProperty(document.documentElement, 'scrollWidth', { value: 800, configurable: true });
  Object.defineProperty(document.documentElement, 'clientHeight', { value: view, configurable: true });
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 800, configurable: true });
  Object.defineProperty(window, 'scrollX', { get: () => at.x, configurable: true });
  Object.defineProperty(window, 'scrollY', { get: () => at.y, configurable: true });
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(((x: number, y: number) => {
    at = { x, y };
  }) as typeof window.scrollTo);
  return {
    scrollTo,
    /** The person scrolls. */
    scrollBy: (y: number) => {
      at = { x: at.x, y };
    }
  };
}

const saved = (): Saved | null => JSON.parse(window.sessionStorage.getItem(SCROLL_KEY) ?? 'null');
const leave = () => window.dispatchEvent(new Event('pagehide'));
const grow = (height: number) =>
  Object.defineProperty(document.documentElement, 'scrollHeight', { value: height, configurable: true });
const record = (y: number, address = '/ui/work/index.html?state=thread', x = 0) =>
  window.sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ address, x, y }));

let keeper: { destroy: () => void } | undefined;

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/ui/work/index.html?state=thread');
  vi.useFakeTimers();
});

afterEach(() => {
  keeper?.destroy();
  keeper = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('saving', () => {
  it('writes the scroll and the address it belongs to when the page is hidden for a reload', () => {
    const page = layout(3000);
    keeper = keepScroll(window);
    page.scrollBy(1240);
    leave();
    expect(saved()).toEqual({ address: '/ui/work/index.html?state=thread', x: 0, y: 1240 });
  });

  it('writes nothing until the page is hidden', () => {
    const page = layout(3000);
    keeper = keepScroll(window);
    page.scrollBy(500);
    expect(window.sessionStorage.getItem(SCROLL_KEY)).toBeNull();
  });

  it('keeps no record for a page that is at the top', () => {
    layout(3000);
    record(10, '/x');
    keeper = keepScroll(window);
    leave();
    expect(window.sessionStorage.getItem(SCROLL_KEY)).toBeNull();
  });

  it('writes the address the page has when it is hidden, so a state opened in place saves its own scroll', () => {
    const page = layout(3000);
    keeper = keepScroll(window);
    window.history.replaceState(null, '', '/ui/work/index.html?state=running');
    page.scrollBy(300);
    leave();
    expect(saved()).toEqual({ address: '/ui/work/index.html?state=running', x: 0, y: 300 });
  });

  it('leaves the hash out of the address: a link to a heading is the same page', () => {
    const page = layout(3000);
    window.history.replaceState(null, '', '/ui/work/index.html?state=thread#lane-2');
    keeper = keepScroll(window);
    page.scrollBy(40);
    leave();
    expect(saved()?.address).toBe('/ui/work/index.html?state=thread');
  });

  it('stops writing once it is destroyed', () => {
    const page = layout(3000);
    keeper = keepScroll(window);
    keeper.destroy();
    page.scrollBy(900);
    leave();
    expect(window.sessionStorage.getItem(SCROLL_KEY)).toBeNull();
  });

  it('survives a storage that refuses (no error, no record)', () => {
    const page = layout(3000);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    keeper = keepScroll(window);
    page.scrollBy(900);
    expect(() => leave()).not.toThrow();
  });
});

describe('restoring', () => {
  it('puts the page back where it was once it has loaded', () => {
    const page = layout(3000);
    record(1240);
    keeper = keepScroll(window);
    expect(page.scrollTo).toHaveBeenCalledWith(0, 1240);
    expect(window.scrollY).toBe(1240);
  });

  it('waits for the load event while the document is still loading', () => {
    const page = layout(3000);
    record(1240);
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    keeper = keepScroll(window);
    expect(page.scrollTo).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('load'));
    expect(page.scrollTo).toHaveBeenCalledWith(0, 1240);
  });

  it('clamps to the page when it is now shorter, and then stops asking', () => {
    const page = layout(1000, 600); // the page can scroll 400 px at most
    record(1240);
    keeper = keepScroll(window);
    expect(page.scrollTo).toHaveBeenLastCalledWith(0, 400);
    vi.advanceTimersByTime(20_000);
    const after = page.scrollTo.mock.calls.length;
    vi.advanceTimersByTime(20_000);
    expect(page.scrollTo.mock.calls.length).toBe(after);
  });

  it('keeps trying for a moment when the page grows after the load (content drawn by script), and lands on the saved place', () => {
    const page = layout(700, 600);
    record(1240);
    keeper = keepScroll(window);
    expect(page.scrollTo).toHaveBeenLastCalledWith(0, 100);
    grow(3000);
    vi.advanceTimersByTime(300);
    expect(page.scrollTo).toHaveBeenLastCalledWith(0, 1240);
    expect(window.scrollY).toBe(1240);
  });

  it('lets go the moment the person scrolls, so a late draw never drags the page back', () => {
    const page = layout(700, 600);
    record(1240);
    keeper = keepScroll(window);
    page.scrollBy(50);
    grow(3000);
    vi.advanceTimersByTime(2000);
    expect(window.scrollY).toBe(50);
  });

  it('does nothing for another address: a state the board opens is not put at the scroll of another state', () => {
    const page = layout(3000);
    record(1240, '/ui/work/index.html?state=running');
    keeper = keepScroll(window);
    expect(page.scrollTo).not.toHaveBeenCalled();
  });

  it('does nothing without a record, and with a record it cannot read', () => {
    const page = layout(3000);
    keeper = keepScroll(window);
    keeper.destroy();
    window.sessionStorage.setItem(SCROLL_KEY, '{not json');
    keeper = keepScroll(window);
    keeper.destroy();
    window.sessionStorage.setItem(
      SCROLL_KEY,
      JSON.stringify({ address: '/ui/work/index.html?state=thread', y: 'low' })
    );
    keeper = keepScroll(window);
    expect(page.scrollTo).not.toHaveBeenCalled();
  });

  it('restores once: a state opened in place later is the page script’s navigate, not a scroll', () => {
    const page = layout(3000);
    record(1240);
    keeper = keepScroll(window);
    page.scrollTo.mockClear();
    window.history.replaceState(null, '', '/ui/work/index.html?state=running');
    window.dispatchEvent(new PopStateEvent('popstate'));
    vi.advanceTimersByTime(5000);
    expect(page.scrollTo).not.toHaveBeenCalled();
  });
});
