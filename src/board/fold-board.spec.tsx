// living-docs-exempt — spec only; docs/board-help.md is updated in the same change.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';

import { ReviewBoard } from './review-board';

const round = roundOf([item('I-1'), item('I-2'), item('I-3')]);
const at = '2026-12-09T09:05:00.000Z';
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};
const card = (id: string) => document.querySelector(`[data-item="${id}"]`) as HTMLElement;
const show = (extra: Partial<Parameters<typeof ReviewBoard>[0]> = {}) => {
  const view = render(<ReviewBoard round={round} target='/page.html' layoutStorage={memory()} {...extra} />);
  document.querySelectorAll('details.rb-section').forEach((d) => ((d as HTMLDetailsElement).open = true));
  return view;
};
const answered = { answer: 'a', note: '', timestamp: at };
const folded = (id: string) => card(id).getAttribute('data-folded') === 'true';

describe('folding the cards', () => {
  it('K1: when the board opens, the answered cards are folded to one line that says what is chosen, and the others are open', () => {
    show({ initialAnswers: { 'I-1': answered } });
    expect(folded('I-1')).toBe(true);
    expect(within(card('I-1')).getByText(/Chosen: A/)).toBeTruthy();
    expect(folded('I-2')).toBe(false);
    expect(within(card('I-2')).getAllByRole('radio').length).toBeGreaterThan(0);
  });

  it('K2: a card is folded and opened with its own button, which says which card; the state is on the button', () => {
    show();
    const button = () => within(card('I-2')).getByRole('button', { name: /Collapse I-2|Expand I-2/ });
    expect(button().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(button());
    expect(folded('I-2')).toBe(true);
    expect(within(card('I-2')).getByText('Not answered yet')).toBeTruthy();
    expect(button().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button());
    expect(folded('I-2')).toBe(false);
  });

  it('K3: answering a card does not fold it under the hand; it stays as it is', () => {
    show();
    fireEvent.click(within(card('I-2')).getAllByRole('radio')[0]);
    expect(folded('I-2')).toBe(false);
  });

  it('K4: Collapse all and Expand all act on every card, and say how many are folded', () => {
    show();
    expect(screen.getByText('0 of 3 collapsed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(['I-1', 'I-2', 'I-3'].every(folded)).toBe(true);
    expect(screen.getByText('3 of 3 collapsed')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Collapse all' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(['I-1', 'I-2', 'I-3'].some(folded)).toBe(false);
  });

  it('K5: a card that asks to be looked at is open when the board opens: an item that changed since it was answered', () => {
    show({ initialAnswers: { 'I-1': answered, 'I-2': answered }, changed: [{ item: 'I-2', parts: ['question'] }], onKeep: () => undefined });
    expect(folded('I-1')).toBe(true);
    expect(folded('I-2')).toBe(false);
    expect(within(card('I-2')).getByRole('button', { name: 'Keep my answer' })).toBeTruthy();
  });

  it('K6: pressing an item in the rail opens its card if it was folded', () => {
    show({ initialAnswers: { 'I-1': answered } });
    expect(folded('I-1')).toBe(true);
    fireEvent.click(within(document.querySelector('.rb-irail') as HTMLElement).getByText('I-1'));
    expect(folded('I-1')).toBe(false);
  });

  it('K7: a round of one question has no fold bar to offer', () => {
    render(<ReviewBoard round={roundOf([item('I-1')])} target='/page.html' layoutStorage={memory()} />);
    expect(screen.queryByRole('button', { name: 'Collapse all' })).toBeNull();
  });
});
