import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { type PageToPanel, type PanelToPage, toPage, toPanel } from '../core/messages';

import { clearAllOps } from './ops';
import { type Outliner, startPage, VERSION } from './page-runtime';

const outliner = (counts: number[] = [1]): Outliner & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    show: (target, label, pulse, accent) => {
      calls.push(`show ${target} | ${label} | ${pulse}${accent ? ` | ${accent}` : ''}`);
      return counts.shift() ?? 1;
    },
    clear: () => void calls.push('clear'),
    destroy: () => void calls.push('destroy')
  };
};

/** The panel in jsdom is the window itself (`window.parent === window`): a message from it carries `source: window`. */
const fromPanel = (message: PanelToPage, source: MessageEventSource | null = window) =>
  window.dispatchEvent(new MessageEvent('message', { data: toPage(message), source }));

let replies: PageToPanel[];
let stop: (() => void) | undefined;

const boot = (out: Outliner = outliner()) => {
  const handle = startPage(out);
  stop = handle.destroy;
  return handle;
};

beforeEach(() => {
  document.body.innerHTML = '<h1 id="t">Title</h1><p class="x">one</p><p class="x">two</p>';
  replies = [];
  vi.spyOn(window, 'postMessage').mockImplementation(((data: unknown) => {
    const envelope = data as { source?: string; message?: PageToPanel };
    if (envelope?.source === toPanel({ type: 'ready' }).source && envelope.message) {
      replies.push(envelope.message);
    }
  }) as typeof window.postMessage);
});

afterEach(() => {
  stop?.();
  stop = undefined;
  clearAllOps(document);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('startPage', () => {
  it('announces ready once the page has loaded, and listens at once', () => {
    boot();
    expect(replies).toEqual([{ type: 'ready', state: '/' }]);
  });

  it('leaves exactly one name on window: __reviewBoard, with a version and destroy()', () => {
    const before = new Set(Object.getOwnPropertyNames(window));
    const handle = boot();
    const added = Object.getOwnPropertyNames(window).filter((name) => !before.has(name));
    expect(added).toEqual(['__reviewBoard']);
    const board = (window as unknown as { __reviewBoard: { version: string; destroy: () => void } }).__reviewBoard;
    expect(board.version).toBe(VERSION);
    expect(typeof board.destroy).toBe('function');
    handle.destroy();
    expect('__reviewBoard' in window).toBe(false);
  });

  it('started twice, it starts once: the second call is the first one', () => {
    const first = boot();
    const second = startPage(outliner());
    expect(second).toBe(first);
    expect(replies.filter((reply) => reply.type === 'ready')).toHaveLength(1);
  });

  it('destroy undoes the ops, removes the listeners and clears the outlines', () => {
    const out = outliner();
    const handle = boot(out);
    fromPanel({ type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] });
    expect((document.getElementById('t') as HTMLElement).style.display).toBe('none');
    handle.destroy();
    expect(document.getElementById('t')?.hasAttribute('style')).toBe(false);
    expect(out.calls).toContain('destroy');
    fromPanel({ type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] });
    expect(document.getElementById('t')?.hasAttribute('style')).toBe(false);
  });

  it('probe counts what each selector finds, changes nothing and draws nothing', () => {
    const out = outliner();
    boot(out);
    const before = document.body.innerHTML;
    fromPanel({ type: 'probe', selectors: ['.x', '#t', '.nope', '[broken'] });
    expect(replies.find((reply) => reply.type === 'probed')).toEqual({
      type: 'probed',
      found: [
        { selector: '.x', count: 2 },
        { selector: '#t', count: 1 },
        { selector: '.nope', count: 0 },
        { selector: '[broken', count: 0 }
      ]
    });
    expect(document.body.innerHTML).toBe(before);
    expect(out.calls).toEqual([]);
  });
});

describe('who may talk to the page', () => {
  it('ignores a message that does not come from the parent window', () => {
    boot();
    const other = document.createElement('iframe');
    document.body.append(other);
    fromPanel({ type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] }, other.contentWindow);
    fromPanel({ type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] }, null);
    expect(document.getElementById('t')?.hasAttribute('style')).toBe(false);
    expect(replies).toEqual([{ type: 'ready', state: '/' }]);
  });

  it('answers to the origin of the board that frames it, and ignores a message from another origin, where the browser says which the board is', () => {
    Object.defineProperty(window.location, 'ancestorOrigins', { value: ['http://127.0.0.1:5000'], configurable: true });
    try {
      boot();
      expect(vi.mocked(window.postMessage).mock.calls.at(-1)?.[1]).toBe('http://127.0.0.1:5000');
      fromPanel({ type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] });
      expect(document.getElementById('t')?.hasAttribute('style')).toBe(false);
      window.dispatchEvent(new MessageEvent('message', { data: toPage({ type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] }), source: window, origin: 'http://127.0.0.1:5000' }));
      expect(document.getElementById('t')?.getAttribute('style')).toContain('display');
    } finally {
      Reflect.deleteProperty(window.location, 'ancestorOrigins');
    }
  });

  it('ignores a message without the channel marker, a payload of another shape and a message of an unknown type', () => {
    boot();
    for (const data of [
      { message: { type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] } },
      { source: 'somebody-else', message: { type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] } },
      'applyOps',
      null,
      { source: toPage({ type: 'clear' }).source, message: { type: 'format-disk' } }
    ]) {
      window.dispatchEvent(new MessageEvent('message', { data, source: window }));
    }
    expect(document.getElementById('t')?.hasAttribute('style')).toBe(false);
    expect(replies).toEqual([{ type: 'ready', state: '/' }]);
  });
});

describe('applyOps and clearOps', () => {
  it('applies the ops and replies with how many nodes matched and which selectors missed', () => {
    boot();
    fromPanel({
      type: 'applyOps',
      itemId: 'O-1',
      ops: [
        { op: 'hide', selector: '.x' },
        { op: 'hide', selector: '#nope' }
      ]
    });
    expect(replies.at(-1)).toEqual({ type: 'opsApplied', itemId: 'O-1', matched: 2, missed: ['#nope'] });
    expect(document.querySelectorAll<HTMLElement>('.x')[1].style.display).toBe('none');
  });

  it('clearOps undoes the ops of that item', () => {
    boot();
    fromPanel({ type: 'applyOps', itemId: 'O-1', ops: [{ op: 'setText', selector: '#t', text: 'Other' }] });
    expect(document.getElementById('t')?.textContent).toBe('Other');
    fromPanel({ type: 'clearOps', itemId: 'O-1' });
    expect(document.getElementById('t')?.textContent).toBe('Title');
  });
});

describe('setEffect (tier 2)', () => {
  it('dispatches review-board:effect on document with the key and the value', () => {
    boot();
    const seen: unknown[] = [];
    const listen = (event: Event) => seen.push((event as CustomEvent).detail);
    document.addEventListener('review-board:effect', listen);
    fromPanel({ type: 'setEffect', key: 'O5', value: 'longest' });
    fromPanel({ type: 'setEffect', key: 'O5', value: null });
    document.removeEventListener('review-board:effect', listen);
    expect(seen).toMatchObject([
      { key: 'O5', value: 'longest' },
      { key: 'O5', value: null }
    ]);
  });

  it('replies effectsSupported with the keys something listened to (preventDefault, or detail.handled)', () => {
    boot();
    const listen = (event: Event) => {
      const custom = event as CustomEvent<{ key: string; handled?: boolean }>;
      if (custom.detail.key === 'O5') {
        custom.preventDefault();
      }
      if (custom.detail.key === 'C1') {
        custom.detail.handled = true;
      }
    };
    document.addEventListener('review-board:effect', listen);
    fromPanel({ type: 'setEffect', key: 'O5', value: 'a' });
    fromPanel({ type: 'setEffect', key: 'ZZ', value: 'a' });
    expect(replies.at(-1)).toEqual({ type: 'effectsSupported', keys: ['O5'] });
    fromPanel({ type: 'setEffect', key: 'C1', value: 'b' });
    document.removeEventListener('review-board:effect', listen);
    expect(replies.at(-1)).toEqual({ type: 'effectsSupported', keys: ['C1', 'O5'] });
  });

  it('with nothing listening it replies an empty list: the item changes nothing here', () => {
    boot();
    fromPanel({ type: 'setEffect', key: 'O5', value: 'a' });
    expect(replies.at(-1)).toEqual({ type: 'effectsSupported', keys: [] });
  });

  it('clear removes every effect that was set (value null) and the outlines, but not the ops', () => {
    const out = outliner();
    boot(out);
    const seen: unknown[] = [];
    const listen = (event: Event) => seen.push((event as CustomEvent).detail);
    document.addEventListener('review-board:effect', listen);
    fromPanel({ type: 'setEffect', key: 'O5', value: 'a' });
    fromPanel({ type: 'applyOps', itemId: 'i', ops: [{ op: 'hide', selector: '#t' }] });
    seen.length = 0;
    fromPanel({ type: 'clear' });
    document.removeEventListener('review-board:effect', listen);
    expect(seen).toMatchObject([{ key: 'O5', value: null }]);
    expect(out.calls).toContain('clear');
    expect((document.getElementById('t') as HTMLElement).style.display).toBe('none');
  });
});

const here = () => `${location.pathname}${location.search}`;
const handle = (event: Event) => event.preventDefault();

describe('navigate', () => {
  afterEach(() => history.replaceState(null, '', '/'));

  it('replaces the search of a page that handles it, without a new history entry, and says where it is now', () => {
    boot();
    const seen: unknown[] = [];
    const listen = (event: Event) => {
      seen.push((event as CustomEvent).detail);
      handle(event);
    };
    document.addEventListener('review-board:navigate', listen);
    const { length } = history;
    fromPanel({ type: 'navigate', state: '?view=running&x=1' });
    expect(location.search).toBe('?view=running&x=1');
    expect(replies.slice(-2)).toEqual([
      { type: 'navigated', state: '/?view=running&x=1' },
      { type: 'stateChanged', state: '/?view=running&x=1' }
    ]);
    fromPanel({ type: 'navigate', state: 'view=done' });
    expect(location.search).toBe('?view=done');
    fromPanel({ type: 'navigate', state: '' });
    expect(location.search).toBe('');
    expect(replies.at(-2)).toEqual({ type: 'navigated', state: '/' });
    document.removeEventListener('review-board:navigate', listen);
    expect(history.length).toBe(length);
    expect(seen).toMatchObject([{ state: '?view=running&x=1' }, { state: 'view=done' }, { state: '' }]);
  });

  it('takes a path and a search too: the address the board resolved for an item', () => {
    boot();
    document.addEventListener('review-board:navigate', handle);
    fromPanel({ type: 'navigate', state: '/ui/work/index.html?state=thread&theme=dark' });
    document.removeEventListener('review-board:navigate', handle);
    expect(here()).toBe('/ui/work/index.html?state=thread&theme=dark');
    expect(replies.at(-2)).toEqual({ type: 'navigated', state: '/ui/work/index.html?state=thread&theme=dark' });
  });

  it('a listener that sets detail.handled counts as handling it', () => {
    boot();
    const listen = (event: Event) => {
      (event as CustomEvent<{ handled: boolean }>).detail.handled = true;
    };
    document.addEventListener('review-board:navigate', listen);
    fromPanel({ type: 'navigate', state: '?view=x' });
    document.removeEventListener('review-board:navigate', listen);
    expect(replies.at(-2)).toEqual({ type: 'navigated', state: '/?view=x' });
  });

  it('says nothing when no listener handled it, and leaves the address as it was', () => {
    boot();
    const count = replies.length;
    const seen: unknown[] = [];
    const listen = (event: Event) => seen.push((event as CustomEvent).detail);
    document.addEventListener('review-board:navigate', listen);
    fromPanel({ type: 'navigate', state: '?view=running' });
    document.removeEventListener('review-board:navigate', listen);
    expect(seen).toHaveLength(1);
    expect(replies).toHaveLength(count);
    expect(here()).toBe('/');
    fromPanel({ type: 'navigate', state: '?view=running' });
    expect(replies).toHaveLength(count);
  });
});

describe('the state of the page', () => {
  afterEach(() => history.replaceState(null, '', '/'));

  it('ready carries the path and the search the page shows', () => {
    history.replaceState(null, '', '/ui/work/index.html?state=vacant');
    boot();
    expect(replies).toEqual([{ type: 'ready', state: '/ui/work/index.html?state=vacant' }]);
  });

  it('a popstate (back or forward in the page) says stateChanged with the new address', () => {
    boot();
    history.replaceState(null, '', '/p?state=two');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(replies.at(-1)).toEqual({ type: 'stateChanged', state: '/p?state=two' });
  });

  it('after destroy a popstate says nothing', () => {
    const started = boot();
    started.destroy();
    const count = replies.length;
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(replies).toHaveLength(count);
  });
});

describe('show', () => {
  it('hands the outline to the outliner and replies how many elements the target found', () => {
    const out = outliner([2]);
    boot(out);
    fromPanel({ type: 'show', target: '.x', label: 'Decision', pulse: true });
    expect(out.calls).toContain('show .x | Decision | true');
    expect(replies.at(-1)).toEqual({ type: 'targetsFound', target: '.x', count: 2 });
  });

  it('hands the accent of the round to the outliner with the target, also when it looks again for a late target', () => {
    vi.useFakeTimers();
    const out = outliner([0, 2]);
    boot(out);
    fromPanel({ type: 'show', target: '.x', label: 'Decision', pulse: true, accent: '#1d6f42' });
    expect(out.calls).toContain('show .x | Decision | true | #1d6f42');
    vi.advanceTimersByTime(150);
    expect(out.calls.filter((call) => call === 'show .x | Decision | true | #1d6f42')).toHaveLength(2);
  });

  it('hands over no accent when the panel sent none: the outliner draws its default', () => {
    const out = outliner([1]);
    boot(out);
    fromPanel({ type: 'show', target: '.x', label: 'Decision', pulse: false });
    expect(out.calls).toContain('show .x | Decision | false');
  });

  it('a target that is not there yet is looked for again, and found later it is replied again', () => {
    vi.useFakeTimers();
    const out = outliner([0, 0, 3]);
    boot(out);
    fromPanel({ type: 'show', target: '.late', label: 'L', pulse: true });
    expect(replies.at(-1)).toEqual({ type: 'targetsFound', target: '.late', count: 0 });
    vi.advanceTimersByTime(250);
    expect(replies.at(-1)).toEqual({ type: 'targetsFound', target: '.late', count: 3 });
    const count = replies.length;
    vi.advanceTimersByTime(5000);
    expect(replies).toHaveLength(count);
  });

  it('a new Show me or a clear stops the search for the old target', () => {
    vi.useFakeTimers();
    const out = outliner([0, 0, 0, 0, 0, 0]);
    boot(out);
    fromPanel({ type: 'show', target: '.late', label: 'L', pulse: true });
    fromPanel({ type: 'clear' });
    const shown = out.calls.length;
    vi.advanceTimersByTime(5000);
    expect(out.calls).toHaveLength(shown);
  });
});

describe('the page changes its own DOM', () => {
  const frame = () =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, 40);
    });
  const rewrite = (text: string) => {
    const fresh = document.createElement('h1');
    fresh.id = 't';
    fresh.textContent = text;
    document.getElementById('t')?.replaceWith(fresh);
  };

  it('lays the operations on again after the page replaced a node; clearing then gives the page back as it is now', async () => {
    boot();
    fromPanel({ type: 'applyOps', itemId: 'O-6', ops: [{ op: 'setText', selector: '#t', text: 'Rebind seats' }] });
    rewrite('Rebind seat');
    await vi.waitFor(() => expect(document.getElementById('t')?.textContent).toBe('Rebind seats'));
    rewrite('Rebind seat');
    await vi.waitFor(() => expect(document.getElementById('t')?.textContent).toBe('Rebind seats'));
    fromPanel({ type: 'clearOps', itemId: 'O-6' });
    expect(document.getElementById('t')?.textContent).toBe('Rebind seat');
    expect(document.querySelectorAll('#t')).toHaveLength(1);
  });

  it('tells the panel again when what an item matches changes (the node went, then came back)', async () => {
    boot();
    fromPanel({ type: 'applyOps', itemId: 'O-6', ops: [{ op: 'hide', selector: '#t' }] });
    const node = document.getElementById('t') as HTMLElement;
    const place = node.nextSibling;
    node.remove();
    await vi.waitFor(() =>
      expect(replies.at(-1)).toEqual({ type: 'opsApplied', itemId: 'O-6', matched: 0, missed: ['#t'] })
    );
    document.body.insertBefore(node, place);
    await vi.waitFor(() =>
      expect(replies.at(-1)).toEqual({ type: 'opsApplied', itemId: 'O-6', matched: 1, missed: [] })
    );
  });

  it('does not follow a page that changes every few milliseconds: capped, then one console warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    boot();
    fromPanel({ type: 'applyOps', itemId: 'O-6', ops: [{ op: 'setText', selector: '#t', text: 'X' }] });
    let landed = 0;
    const loop = setInterval(() => {
      landed += document.getElementById('t')?.textContent === 'X' ? 1 : 0;
      rewrite('Title');
    }, 5);
    await new Promise((resolve) => {
      setTimeout(resolve, 1300);
    });
    const first = landed;
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    clearInterval(loop);
    expect(first).toBeGreaterThan(0);
    // The first tick finds the text the board's own applyOps wrote, so up to 10 re-applications show as 11.
    expect(first).toBeLessThanOrEqual(11);
    expect(landed).toBeLessThanOrEqual(first);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toMatch(/keeps changing/);
  }, 10000);

  it('destroy takes the watcher away with the operations: a later re-render is left alone', async () => {
    const started = boot();
    fromPanel({ type: 'applyOps', itemId: 'O-6', ops: [{ op: 'setText', selector: '#t', text: 'Other' }] });
    started.destroy();
    rewrite('Title');
    await frame();
    expect(document.getElementById('t')?.textContent).toBe('Title');
  });
});

describe('the scroll of the frame over a reload', () => {
  const KEY = 'review-board:scroll';
  let scrollTo: MockInstance<typeof window.scrollTo>;
  let at = 0;

  beforeEach(() => {
    at = 0;
    window.sessionStorage.clear();
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 5000, configurable: true });
    Object.defineProperty(document.documentElement, 'clientHeight', { value: 600, configurable: true });
    Object.defineProperty(window, 'scrollY', { get: () => at, configurable: true });
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, y: number) => {
      at = y;
    }) as typeof window.scrollTo);
  });

  it('restores the scroll the last visit of this address left, when the script starts', () => {
    window.sessionStorage.setItem(KEY, JSON.stringify({ address: '/', x: 0, y: 900 }));
    boot();
    expect(scrollTo).toHaveBeenCalledWith(0, 900);
  });

  it('saves the scroll when the page is hidden, and takes its listener away with destroy()', () => {
    const started = boot();
    at = 700;
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null')).toEqual({ address: '/', x: 0, y: 700 });
    window.sessionStorage.clear();
    started.destroy();
    window.dispatchEvent(new Event('pagehide'));
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it('does not fight a navigate from the board: the state opens in place and the scroll is left alone', () => {
    window.sessionStorage.setItem(KEY, JSON.stringify({ address: '/', x: 0, y: 900 }));
    boot();
    scrollTo.mockClear();
    document.addEventListener('review-board:navigate', (event) => event.preventDefault(), { once: true });
    fromPanel({ type: 'navigate', state: '?state=running' });
    expect(window.location.search).toBe('?state=running');
    expect(scrollTo).not.toHaveBeenCalled();
    window.history.replaceState(null, '', '/');
  });

  it('does not restore a scroll that belongs to another state', () => {
    window.history.replaceState(null, '', '/?state=running');
    window.sessionStorage.setItem(KEY, JSON.stringify({ address: '/?state=thread', x: 0, y: 900 }));
    boot();
    expect(scrollTo).not.toHaveBeenCalled();
    window.history.replaceState(null, '', '/');
  });
});
