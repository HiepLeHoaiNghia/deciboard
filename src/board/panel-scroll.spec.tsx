import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rounds } from '../core/fixtures/rounds';
import type { Round } from '../core/round-types';

import { ReviewBoard } from './review-board';

const round = rounds[0] as Round;
const other = { ...round, id: 'another-round' } as Round;

const memory = () => {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => void (data[key] = value)
  };
};
type Memory = ReturnType<typeof memory>;

/** jsdom has no layout: an element keeps the `scrollTop` it is given, as a browser does for an element tall enough. */
const tops = new WeakMap<Element, number>();

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
  Object.defineProperty(HTMLElement.prototype, 'scrollTop', {
    configurable: true,
    get(this: Element) {
      return tops.get(this) ?? 0;
    },
    set(this: Element, value: number) {
      tops.set(this, value);
    }
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTop');
});

const board = (storage: Memory, which: Round = round) =>
  render(<ReviewBoard round={which} target='/page.html' layoutStorage={storage} />);
const scroller = () => document.querySelector('.rb-scroll') as HTMLElement;
const scrollTo = (top: number) => {
  scroller().scrollTop = top;
  fireEvent.scroll(scroller());
};
const settle = () => act(() => void vi.advanceTimersByTime(500));
const section = (id: string) => document.querySelector(`[data-section="${id}"]`) as HTMLDetailsElement;
const toggle = (id: string, open: boolean) => {
  section(id).open = open;
  fireEvent(section(id), new Event('toggle'));
};

describe('the scroll of the sidebar', () => {
  it('comes back where it was after a reload', () => {
    const storage = memory();
    board(storage);
    scrollTo(640);
    settle();
    cleanup(); // the reload: the board is gone, the storage stays
    board(storage);
    expect(scroller().scrollTop).toBe(640);
  });

  it('is saved when the page is hidden even before the pause after the last scroll has passed', () => {
    const storage = memory();
    board(storage);
    scrollTo(310);
    window.dispatchEvent(new Event('pagehide'));
    cleanup();
    board(storage);
    expect(scroller().scrollTop).toBe(310);
  });

  it('is kept per round: another round starts at the top', () => {
    const storage = memory();
    board(storage);
    scrollTo(640);
    settle();
    cleanup();
    board(storage, other);
    expect(scroller().scrollTop).toBe(0);
    cleanup();
    board(storage);
    expect(scroller().scrollTop).toBe(640);
  });

  it('starts at the top for a person who has never scrolled', () => {
    board(memory());
    expect(scroller().scrollTop).toBe(0);
  });

  it('is not overwritten by the zero a collapsed sidebar reads, and is put back when the sidebar opens again', () => {
    const storage = memory();
    board(storage);
    scrollTo(500);
    settle();
    fireEvent.click(document.querySelector('[data-focus="collapse"]') as HTMLElement);
    tops.set(scroller(), 0);
    window.dispatchEvent(new Event('pagehide'));
    settle();
    fireEvent.click(document.querySelector('[data-focus="rail"]') as HTMLElement);
    expect(scroller().scrollTop).toBe(500);
    fireEvent.click(document.querySelector('[data-focus="collapse"]') as HTMLElement);
    cleanup(); // a reload while collapsed keeps the place too: it comes back when the sidebar opens
    board(storage);
    fireEvent.click(document.querySelector('[data-focus="rail"]') as HTMLElement);
    expect(scroller().scrollTop).toBe(500);
  });

  it('is remembered nowhere when the board is told to remember nothing', () => {
    const first = render(<ReviewBoard round={round} target='/page.html' layoutStorage={null} />);
    scrollTo(640);
    settle();
    first.unmount();
    render(<ReviewBoard round={round} target='/page.html' layoutStorage={null} />);
    expect(scroller().scrollTop).toBe(0);
  });

  it('survives a storage that refuses', () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      }
    };
    render(<ReviewBoard round={round} target='/page.html' layoutStorage={storage} />);
    scrollTo(640);
    expect(() => settle()).not.toThrow();
  });
});

describe('the open sections', () => {
  it('are the same after a reload: the ones the person opened stay open, the ones they closed stay closed', () => {
    const storage = memory();
    board(storage);
    const [first, second] = round.groups.map((group) => group.id);
    toggle(first, false);
    toggle(second, true);
    cleanup();
    board(storage);
    expect(section(first).open).toBe(false);
    expect(section(second).open).toBe(true);
  });

  it('are kept with the scroll: both come back together', () => {
    const storage = memory();
    board(storage);
    toggle(round.groups[1].id, true);
    scrollTo(900);
    settle();
    cleanup();
    board(storage);
    expect(section(round.groups[1].id).open).toBe(true);
    expect(scroller().scrollTop).toBe(900);
  });
});
