import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { item, roundOf } from '../../core/lint-test-rounds';
import { fakeStore } from '../fake-store';

import { PLACE_KEY } from './menu-place';
import { RoundActions } from './index';

const memory = (start: Record<string, string> = {}) => {
  const data = { ...start };
  return { data, getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
};

const round = roundOf([item('I-1')]);

describe('the round actions', () => {
  it('O1: Clear highlights goes straight to the store', () => {
    const store = fakeStore(round);
    render(<RoundActions round={round} store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear highlights' }));
    expect(store.clearHighlights).toHaveBeenCalledOnce();
  });

  it('O1: Clear answers needs a second press, and leaving the button takes the question back', () => {
    const store = fakeStore(round);
    render(<RoundActions round={round} store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear answers' }));
    expect(store.reset).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByRole('button', { name: 'Really clear every answer?' }));
    expect(screen.getByRole('button', { name: 'Clear answers' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear answers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Really clear every answer?' }));
    expect(store.reset).toHaveBeenCalledOnce();
  });

  it('S2: the actions are a small menu that is always in sight (a toolbar, not a folded menu), each button named for a screen reader', () => {
    render(<RoundActions round={round} store={fakeStore(round)} />);
    const bar = screen.getByRole('toolbar', { name: 'Round actions' });
    expect(bar.querySelectorAll('button')).toHaveLength(5);
    for (const name of ['Clear highlights', 'Load answers from a file', 'Clear answers']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(document.querySelector('details')).toBeNull();
  });

  it('S3: with nothing to take back, Clear highlights and Clear answers are off; Load answers never is', () => {
    render(<RoundActions round={round} store={fakeStore(round)} hasAnswers={false} hasHighlights={false} />);
    expect((screen.getByRole('button', { name: 'Clear highlights' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Clear answers' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Load answers from a file' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('S4: the text size sits behind one button and opens the three sizes, the one in use pressed', () => {
    const sizes: string[] = [];
    render(<RoundActions round={round} store={fakeStore(round)} font='medium' onFont={(size) => sizes.push(size)} />);
    expect(screen.queryByRole('group', { name: 'Text size' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Text size' }));
    const group = screen.getByRole('group', { name: 'Text size' });
    expect(group.querySelector('[aria-pressed="true"]')?.textContent).toBe('Medium');
    fireEvent.click(screen.getByRole('button', { name: 'Large' }));
    expect(sizes).toEqual(['large']);
  });

  it('L1: the language sits behind one button and opens the languages by their own names, the one in use pressed; without a way to change it there is no such button', () => { // living-docs-exempt — spec
    const chosen: string[] = [];
    const { unmount } = render(<RoundActions round={round} store={fakeStore(round)} language='en' onLanguage={(language) => chosen.push(language)} />);
    expect(screen.queryByRole('group', { name: 'Language' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Language' }));
    const group = screen.getByRole('group', { name: 'Language' });
    expect([...group.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['English', 'Tiếng Việt']);
    expect(group.querySelector('[aria-pressed="true"]')?.textContent).toBe('English');
    fireEvent.click(screen.getByRole('button', { name: 'Tiếng Việt' }));
    expect(chosen).toEqual(['vi']);
    unmount();

    render(<RoundActions round={round} store={fakeStore(round)} language='en' />);
    expect(screen.queryByRole('button', { name: 'Language' })).toBeNull();
  });

  describe('where the menu is put', () => {
    // jsdom has no layout: the menu is 40 x 160 at the top right of a page that ends at x = 800, moved by whatever its transform says.
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('rb-fab-anchor')) return new DOMRect(800, 0, 0, 600);
        const [x, y] = (/translate\((-?\d+)px, (-?\d+)px\)/.exec(this.style.transform) ?? []).slice(1).map(Number);
        return this.classList.contains('rb-fab') ? new DOMRect(748 + (x ?? 0), 72 + (y ?? 0), 40, 160) : new DOMRect();
      });
    });
    afterEach(() => vi.restoreAllMocks());
    const toolbar = () => screen.getByRole('toolbar', { name: 'Round actions' });
    const key = (name: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(screen.getByRole('button', { name: 'Move the menu' }), { key: name, ...init });

    it('M1: the handle moves the menu with the arrow keys (Shift for four steps), never out of the page, and Home puts it back; the place is remembered', () => {
      const storage = memory();
      const { unmount } = render(<RoundActions round={round} store={fakeStore(round)} storage={storage} />);
      expect(toolbar().style.transform).toBe('translate(0px, 0px)');
      key('ArrowLeft');
      key('ArrowDown', { shiftKey: true });
      expect(toolbar().style.transform).toBe('translate(-16px, 64px)');
      key('ArrowRight');
      key('ArrowRight');
      expect(toolbar().style.transform).toBe('translate(8px, 64px)');
      for (let i = 0; i < 80; i += 1) key('ArrowUp', { shiftKey: true });
      expect(toolbar().style.transform).toBe('translate(8px, -68px)');
      expect(JSON.parse(storage.data[PLACE_KEY])).toEqual({ x: 8, y: -68, folded: false });
      unmount();
      render(<RoundActions round={round} store={fakeStore(round)} storage={storage} />);
      expect(toolbar().style.transform).toBe('translate(8px, -68px)');
      key('Home');
      expect(toolbar().style.transform).toBe('translate(0px, 0px)');
      expect(JSON.parse(storage.data[PLACE_KEY])).toEqual({ x: 0, y: 0, folded: false });
    });

    it('M2: a place saved on a bigger screen is brought back inside the page when the menu opens', () => {
      render(<RoundActions round={round} store={fakeStore(round)} storage={memory({ [PLACE_KEY]: JSON.stringify({ x: -5000, y: 5000, folded: false }) })} />);
      expect(toolbar().style.transform).toBe('translate(-744px, 532px)');
    });

    it('M3: Fold leaves the handle and the fold button only; Open brings the actions back; the choice is remembered', () => {
      const storage = memory();
      render(<RoundActions round={round} store={fakeStore(round)} storage={storage} />);
      fireEvent.click(screen.getByRole('button', { name: 'Fold the menu' }));
      expect(toolbar().querySelectorAll('button')).toHaveLength(2);
      expect(screen.queryByRole('button', { name: 'Clear answers' })).toBeNull();
      expect(JSON.parse(storage.data[PLACE_KEY]).folded).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Open the menu' }));
      expect(screen.getByRole('button', { name: 'Clear answers' })).toBeTruthy();
      expect(JSON.parse(storage.data[PLACE_KEY]).folded).toBe(false);
    });
  });
});
