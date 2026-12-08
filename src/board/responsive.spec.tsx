import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';
import { rounds } from '../core/fixtures/rounds';
import type { Round } from '../core/round-types';

import { en } from './i18n/messages-en';
import { vi as vietnamese } from './i18n/messages-vi';
import { FONT_KEY, FONT_SIZES } from './layout/font-size';
import { fakeStore } from './fake-store';
import { RoundActions } from './round-actions';
import { ReviewBoard } from './review-board';

const round = rounds[0] as Round;
const memory = (initial: Record<string, string> = {}) => {
  const data: Record<string, string> = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};
const root = () => document.querySelector('.rb-root') as HTMLElement;

function narrowWindow(narrow: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: narrow && query.includes('max-width'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  })) as unknown as typeof window.matchMedia;
}

describe('the text size control', () => {
  it('F3: the menu has a Text size button that opens small, medium and large, shows the one in use, and reports the one pressed', () => {
    const onFont = vi.fn();
    render(<RoundActions round={roundOf([item('I-1')])} store={fakeStore(roundOf([item('I-1')]))} font='medium' onFont={onFont} />);
    fireEvent.click(screen.getByRole('button', { name: en.textSize }));
    const group = screen.getByRole('group', { name: en.textSize });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual([en.fontSmall, en.fontMedium, en.fontLarge]);
    expect(within(group).getByRole('button', { name: en.fontMedium }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: en.fontLarge }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(within(group).getByRole('button', { name: en.fontLarge }));
    expect(onFont).toHaveBeenCalledWith('large');
  });

  it('F3: without the props there is no such control (the unit alone stays as it was)', () => {
    render(<RoundActions round={roundOf([item('I-1')])} store={fakeStore(roundOf([item('I-1')]))} />);
    expect(screen.queryByRole('button', { name: en.textSize })).toBeNull();
  });

  it('F1: the board text is 15 px by default, is changed by the control and is remembered by the browser', () => {
    const storage = memory();
    const first = render(<ReviewBoard round={round} target='/page.html' layoutStorage={storage} />);
    expect(root().style.getPropertyValue('--rb-fs')).toBe(`${FONT_SIZES.medium}px`);
    fireEvent.click(screen.getByRole('button', { name: en.textSize }));
    fireEvent.click(screen.getByRole('button', { name: en.fontLarge }));
    expect(root().style.getPropertyValue('--rb-fs')).toBe(`${FONT_SIZES.large}px`);
    expect(storage.data[FONT_KEY]).toBe('large');
    first.unmount();
    render(<ReviewBoard round={round} target='/page.html' layoutStorage={storage} />);
    expect(root().style.getPropertyValue('--rb-fs')).toBe(`${FONT_SIZES.large}px`);
  });

  it('F3: the control speaks the language of the round', () => {
    render(<ReviewBoard round={{ ...round, language: 'vi' }} target='/page.html' layoutStorage={memory()} />);
    expect(screen.getByRole('button', { name: vietnamese.textSize })).toBeTruthy();
  });
});

describe('the page on a narrow window', () => {
  const original = window.matchMedia;
  afterEach(() => {
    window.matchMedia = original;
  });

  it('N2: on a wide window there is no toggle and the board is not marked narrow', () => {
    narrowWindow(false);
    render(<ReviewBoard round={round} target='/page.html' layoutStorage={memory()} />);
    expect(screen.queryByRole('button', { name: en.showPage })).toBeNull();
    expect(root().hasAttribute('data-narrow')).toBe(false);
  });

  it('N2: on a narrow window the page is behind a toggle that starts closed, and the toggle opens and closes it', () => {
    narrowWindow(true);
    render(<ReviewBoard round={round} target='/page.html' layoutStorage={memory()} />);
    expect(root().hasAttribute('data-narrow')).toBe(true);
    const toggle = screen.getByRole('button', { name: en.showPage });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(root().hasAttribute('data-stage-open')).toBe(false);
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: en.hidePage }).getAttribute('aria-expanded')).toBe('true');
    expect(root().hasAttribute('data-stage-open')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: en.hidePage }));
    expect(root().hasAttribute('data-stage-open')).toBe(false);
  });

  it('N2: Show me opens the page, since that is where it shows', () => {
    narrowWindow(true);
    render(<ReviewBoard round={round} target='/page.html' layoutStorage={memory()} />);
    expect(root().hasAttribute('data-stage-open')).toBe(false);
    document.querySelectorAll('details.rb-section').forEach((d) => ((d as HTMLDetailsElement).open = true));
    fireEvent.click(screen.getAllByRole('button', { name: en.showMe })[0]);
    expect(root().hasAttribute('data-stage-open')).toBe(true);
  });

  it('N2: the toggle speaks the language of the round', () => {
    narrowWindow(true);
    render(<ReviewBoard round={{ ...round, language: 'vi' }} target='/page.html' layoutStorage={memory()} />);
    expect(screen.getByRole('button', { name: vietnamese.showPage })).toBeTruthy();
  });
});
