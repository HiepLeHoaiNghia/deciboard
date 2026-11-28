import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOARD_SOURCE, type PageToPanel, type PanelToPage, toPanel } from '../core/messages';
import type { Round } from '../core/round-types';
import { validateRound } from '../core/round-validate';
import fixture from '../host/fixtures/round.json';

import { ReviewBoard } from './review-board';

const checked = validateRound(fixture);
if (!checked.ok) {
  throw new Error('the fixture round is not valid');
}
// A-1 lives on state a, A-2 and B-1 on state b, A-3 on no state in particular.
const STATES: Record<string, string> = { 'A-1': '?view=a', 'A-2': '?view=b', 'B-1': '?view=b' };
const round: Round = {
  ...checked.round,
  items: checked.round.items.map((entry) => (STATES[entry.id] ? { ...entry, state: STATES[entry.id] } : entry))
};
const TARGET = '/page.html?v=1';
const AT_A = '/page.html?v=1&view=a';
const AT_B = '/page.html?v=1&view=b';

const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};
const frame = () => screen.getByTitle('Page under review') as HTMLIFrameElement;
const item = (id: string) => document.querySelector(`[data-item="${id}"]`) as HTMLElement;
const choose = (id: string, label: RegExp) => fireEvent.click(within(item(id)).getByRole('radio', { name: label }));
const showMe = (id: string) => fireEvent.click(within(item(id)).getByRole('button', { name: 'Show me' }));

let post: ReturnType<typeof vi.spyOn>;
const sent = (): PanelToPage[] =>
  post.mock.calls.map(([envelope]) => {
    expect((envelope as { source: string }).source).toBe(BOARD_SOURCE);
    return (envelope as { message: PanelToPage }).message;
  });
const said = (message: PageToPanel) =>
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: toPanel(message), source: frame().contentWindow }));
  });
/** The page handled a navigate: it says navigated and then the state it is on. */
const arrives = (state: string) => {
  said({ type: 'navigated', state });
  said({ type: 'stateChanged', state });
};
const types = (type: PanelToPage['type']) => sent().filter((message) => message.type === type);
const navigates = () => types('navigate').map((message) => (message as { state: string }).state);
const opsOf = (id: string) => sent().filter((m) => (m.type === 'applyOps' || m.type === 'clearOps') && m.itemId === id);
const note = () => screen.getByRole('status', { name: 'Page opened' }).textContent;
const caption = () => document.querySelector('.rb-status')?.textContent ?? '';

const open = (state: string) => {
  render(<ReviewBoard round={round} target={TARGET} layoutStorage={memory()} />);
  post = vi.spyOn(frame().contentWindow as Window, 'postMessage');
  said({ type: 'ready', state });
  post.mockClear();
};
/** An address given to the frame makes the browser a new window for it: listen to that one. */
const reloaded = () => {
  post = vi.spyOn(frame().contentWindow as Window, 'postMessage');
  post.mockClear();
};

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});
afterEach(() => vi.useRealTimers());

describe('Show me opens the state of the item', () => {
  it('asks the page to navigate to the address of the item, and outlines only once the page has arrived', () => {
    open(TARGET);
    showMe('A-2');
    expect(navigates()).toEqual([AT_B]);
    expect(types('show')).toEqual([]);
    arrives(AT_B);
    expect(types('show')).toContainEqual({
      type: 'show',
      target: '#stop',
      label: 'Decision A-2 is about this',
      pulse: true,
      accent: '#0b57d0'
    });
    expect(navigates()).toEqual([AT_B]);
    expect(frame().getAttribute('src')).toBe(TARGET);
  });

  it('asks nothing when the page already shows the state: the outline goes at once', () => {
    open(AT_B);
    showMe('A-2');
    expect(navigates()).toEqual([]);
    expect(types('show')).toHaveLength(1);
  });

  it('a page that rewrote its own address (another order, more parameters) still counts as showing the state', () => {
    open('/page.html?view=b&tab=progress&v=1&f=all');
    showMe('A-2');
    expect(navigates()).toEqual([]);
    expect(types('show')).toHaveLength(1);
  });

  it('the button reads as pressed at once, before the page has arrived', () => {
    open(TARGET);
    showMe('A-2');
    expect(within(item('A-2')).getByRole('button', { name: 'Show me' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('an item with no state outlines on whatever the page shows', () => {
    open(AT_A);
    showMe('A-3');
    expect(navigates()).toEqual([]);
    expect(types('show')).toHaveLength(1);
  });

  it('falls back to loading the address when the page does not reply within 400 ms, and says so', () => {
    vi.useFakeTimers();
    open(TARGET);
    showMe('A-2');
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(frame().getAttribute('src')).toBe(TARGET);
    expect(note()).toBe('');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(frame().getAttribute('src')).toBe(AT_B);
    expect(note()).toBe('Opened ?view=b (the page does not handle navigation, so it reloaded)');
    reloaded();
    said({ type: 'ready', state: AT_B });
    expect(types('show')).toContainEqual({
      type: 'show',
      target: '#stop',
      label: 'Decision A-2 is about this',
      pulse: true,
      accent: '#0b57d0'
    });
  });

  it('after a reload the answers stay and the operations of the state are laid on again', () => {
    vi.useFakeTimers();
    open(AT_A);
    choose('A-1', /Oldest first/);
    expect(opsOf('A-1').at(-1)).toMatchObject({ type: 'applyOps' });
    showMe('A-2');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    reloaded();
    said({ type: 'ready', state: AT_B });
    expect(opsOf('A-1').at(-1)).toEqual({ type: 'clearOps', itemId: 'A-1' });
    expect((within(item('A-1')).getByRole('radio', { name: /Oldest first/ }) as HTMLInputElement).checked).toBe(true);
    showMe('A-1');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(frame().getAttribute('src')).toBe(AT_A);
    reloaded();
    said({ type: 'ready', state: AT_A });
    expect(opsOf('A-1').at(-1)).toMatchObject({ type: 'applyOps', itemId: 'A-1' });
    expect(types('show')).toHaveLength(1);
  });

  it('a page that answers in time is never reloaded and nothing is said', () => {
    vi.useFakeTimers();
    open(TARGET);
    showMe('A-2');
    act(() => {
      vi.advanceTimersByTime(200);
    });
    arrives(AT_B);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(frame().getAttribute('src')).toBe(TARGET);
    expect(note()).toBe('');
  });
});

describe('answering opens the state too, and the operations belong to their state', () => {
  it('a choice on the state already shown is applied at once, with no navigate', () => {
    open(AT_A);
    choose('A-1', /Oldest first/);
    expect(navigates()).toEqual([]);
    expect(opsOf('A-1').at(-1)).toMatchObject({ type: 'applyOps', itemId: 'A-1' });
  });

  it('a choice on another state opens it, and applies the operations when the page has arrived there', () => {
    open(AT_A);
    choose('A-2', /No button/);
    expect(navigates()).toEqual([AT_B]);
    expect(opsOf('A-2').every((message) => message.type === 'clearOps')).toBe(true);
    arrives(AT_B);
    expect(opsOf('A-2').at(-1)).toEqual({ type: 'applyOps', itemId: 'A-2', ops: [{ op: 'hide', selector: '#stop' }] });
  });

  it('the answer of a state the page has left stays, and is laid on again when the page comes back', () => {
    open(AT_A);
    choose('A-1', /Oldest first/);
    choose('A-2', /No button/);
    arrives(AT_B);
    expect(opsOf('A-1').at(-1)).toEqual({ type: 'clearOps', itemId: 'A-1' });
    arrives(AT_A);
    expect(opsOf('A-1').at(-1)).toMatchObject({ type: 'applyOps', itemId: 'A-1' });
    expect(opsOf('A-2').at(-1)).toEqual({ type: 'clearOps', itemId: 'A-2' });
  });

  it('an item with no state is applied on every state', () => {
    open(AT_A);
    choose('A-3', /No banner/);
    arrives(AT_B);
    expect(opsOf('A-3').at(-1)).toMatchObject({ type: 'applyOps', itemId: 'A-3' });
  });

  it('takes the state from a popstate of the page (stateChanged) as well as from ready', () => {
    open(AT_A);
    choose('A-2', /No button/);
    arrives(AT_B);
    post.mockClear();
    said({ type: 'stateChanged', state: AT_A });
    expect(opsOf('A-2').at(-1)).toEqual({ type: 'clearOps', itemId: 'A-2' });
  });
});

describe('no warning for a thing that is fine', () => {
  it('names the selectors that matched nothing only while the item is on the state the page shows', () => {
    open(AT_B);
    said({ type: 'opsApplied', itemId: 'A-2', matched: 0, missed: ['#stop'] });
    expect(item('A-2').textContent).toContain('nothing at #stop');
    arrives(AT_A);
    expect(item('A-2').textContent).not.toContain('nothing at #stop');
  });

  it('a late report of an item of another state shows nothing', () => {
    open(AT_A);
    said({ type: 'opsApplied', itemId: 'A-2', matched: 0, missed: ['#stop'] });
    expect(item('A-2').textContent).not.toContain('nothing at #stop');
  });

  it('an item with no state still warns on any state', () => {
    open(AT_A);
    said({ type: 'opsApplied', itemId: 'A-3', matched: 0, missed: ['#banner'] });
    expect(item('A-3').textContent).toContain('nothing at #banner');
  });
});

describe('No preference is no answer', () => {
  it('clears the operations of the item in place and moves the frame nowhere', () => {
    open(AT_A);
    choose('A-1', /Oldest first/);
    choose('A-2', /No button/);
    arrives(AT_B);
    post.mockClear();
    choose('A-2', /No preference/);
    expect(opsOf('A-2').at(-1)).toEqual({ type: 'clearOps', itemId: 'A-2' });
    expect(navigates()).toEqual([]);
    expect(frame().getAttribute('src')).toBe(TARGET);
  });

  it('does not open the state of the item either', () => {
    open(AT_A);
    choose('A-2', /No preference/);
    expect(navigates()).toEqual([]);
  });
});

describe('the address under the frame', () => {
  it('shows the address the target has, then the one the page reports now', () => {
    open(TARGET);
    expect(caption()).toContain(`Page under review: ${TARGET}`);
    arrives(AT_B);
    expect(caption()).toContain(`Page under review: ${AT_B}`);
    said({ type: 'stateChanged', state: '/elsewhere?x=1' });
    expect(caption()).toContain('Page under review: /elsewhere?x=1');
    expect(caption()).not.toContain(AT_B);
  });

  it('is the address the page said on ready, after a reload', () => {
    open(TARGET);
    said({ type: 'ready', state: AT_A });
    expect(caption()).toContain(`Page under review: ${AT_A}`);
  });
});
