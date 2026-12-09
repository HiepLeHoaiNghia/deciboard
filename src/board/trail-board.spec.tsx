import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';

import { ReviewBoard } from './review-board';

const round = roundOf([item('I-1'), item('I-2')]);
const at = '2026-11-10T09:05:00.000Z';
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};
const card = (id: string) => document.querySelector(`[data-item="${id}"]`) as HTMLElement;

describe('the board and the audit trail', () => {
  const show = (extra: Partial<Parameters<typeof ReviewBoard>[0]> = {}) => {
    const view = render(<ReviewBoard round={round} target='/page.html' layoutStorage={memory()} {...extra} />);
    document.querySelectorAll('details.rb-section').forEach((d) => ((d as HTMLDetailsElement).open = true));
    return view;
  };

  it('B1: each card shows the changes of its own item, and only those', () => {
    show({ initialAnswers: { 'I-1': { answer: 'b', note: '', timestamp: at } }, history: [{ item: 'I-1', from: 'a', to: 'b', at }, { item: 'I-2', from: 'a', to: 'b', at }] });
    // The answered card starts folded; it is opened to read what happened to its answer.
    fireEvent.click(within(card('I-1')).getByRole('button', { name: 'Expand I-1' }));
    expect(within(card('I-1')).getByText('Changed from "A" to "B" at 2026-11-10 09:05 UTC')).toBeTruthy();
    expect(within(card('I-2')).getByText('Changed from "A" to "B" at 2026-11-10 09:05 UTC')).toBeTruthy();
    expect(screen.getAllByText(/Changed from/)).toHaveLength(2);
  });

  it('B1: only the item that changed has the mark and the button, and the button says which item', () => {
    const onKeep = vi.fn();
    show({ changed: [{ item: 'I-2', parts: ['question'] }], onKeep });
    expect(within(card('I-1')).queryByRole('button', { name: 'Keep my answer' })).toBeNull();
    fireEvent.click(within(card('I-2')).getByRole('button', { name: 'Keep my answer' }));
    expect(onKeep).toHaveBeenCalledWith('I-2');
    expect(within(card('I-2')).getByText('Changed since you answered: question')).toBeTruthy();
  });

  it('B1: a board that is given nothing about the trail looks as it did', () => {
    show();
    expect(screen.queryByText(/Changed from|Changed since/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep my answer' })).toBeNull();
  });
});
