import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';

import { ReviewBoard } from './review-board';

const round = roundOf([item('I-1'), item('I-2')]);
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
};
const show = (props: Partial<Parameters<typeof ReviewBoard>[0]> = {}) => render(<ReviewBoard round={round} layoutStorage={memory()} {...props} />);
const choose = (id: string, label: string) => {
  document.querySelectorAll('details.rb-section').forEach((d) => ((d as HTMLDetailsElement).open = true));
  const card = document.querySelector(`[data-item="${id}"]`) as HTMLElement;
  fireEvent.click(within(card).getByRole('radio', { name: new RegExp(`^${label}`) }));
};

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});

describe('the Submit button (#53)', () => {
  it('B1: it is disabled until every item is decided, and pressing it calls onSubmit once', () => {
    const onSubmit = vi.fn();
    show({ onSubmit });
    const button = screen.getByRole('button', { name: 'Submit decisions' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    choose('I-1', 'A');
    expect(button.disabled).toBe(true);
    choose('I-2', 'B');
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('B2: after the host kept the Submit the button is off and the board says so; with no onSubmit there is no button', () => {
    const { unmount } = show({ onSubmit: vi.fn(), submitted: true, initialAnswers: { 'I-1': { answer: 'a', note: '', timestamp: '' }, 'I-2': { answer: 'b', note: '', timestamp: '' } } });
    expect((screen.getByRole('button', { name: 'Submit decisions' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Submitted\. The agent has your decisions/)).toBeTruthy();
    unmount();
    show();
    expect(screen.queryByRole('button', { name: 'Submit decisions' })).toBeNull();
  });
});
