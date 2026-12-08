// living-docs-exempt — spec only; docs/revision-requests.md is updated in the same change.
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

describe('the final button (#53)', () => {
  it('B1: it is disabled until every item is decided, and pressing it calls onSubmit once', () => {
    const onSubmit = vi.fn();
    show({ onSubmit });
    const button = screen.getByRole('button', { name: /Confirm all/ }) as HTMLButtonElement;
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
    expect((screen.getByRole('button', { name: /Confirm all/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Submitted\. The agent has your decisions/)).toBeTruthy();
    unmount();
    show();
    expect(screen.queryByRole('button', { name: /Confirm all/ })).toBeNull();
  });

  it('B3: a request to revise stands for an item with no answer; the button then says it sends change requests and the agent will NOT build', () => {
    const onSubmit = vi.fn();
    show({ onSubmit });
    choose('I-1', 'A');
    const card = document.querySelector('[data-item="I-2"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: /Request change/ }));
    const button = screen.getByRole('button', { name: /Send 1 change request: the agent will NOT build/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(screen.getByText(/1 decided · 0 with note · 1 change request \(1 without reason\)/)).toBeTruthy();
    fireEvent.click(button);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('B4: one change request is enough to send: the other items need no answer, and the card has its own "Send to the agent now"', () => {
    const onSubmit = vi.fn();
    show({ onSubmit });
    const card = document.querySelector('[data-item="I-1"]') as HTMLElement;
    document.querySelectorAll('details.rb-section').forEach((d) => ((d as HTMLDetailsElement).open = true));
    expect(within(card).queryByRole('button', { name: /Send to the agent now/ })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: /Request change/ }));
    expect((screen.getByRole('button', { name: /Send 1 change request/ }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(within(card).getByRole('button', { name: /Send to the agent now/ }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('B5: once the requests are sent nothing can be changed or confirmed: the button waits, the card is locked and has no Send', () => {
    show({ onSubmit: vi.fn(), revisionSent: true, submitted: true, initialFeedback: [{ item: 'I-1', kind: 'revision', reasons: [], note: '', timestamp: '' }] });
    document.querySelectorAll('details.rb-section').forEach((d) => ((d as HTMLDetailsElement).open = true));
    const button = screen.getByRole('button', { name: /waiting for the agent to revise/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /Confirm all/ })).toBeNull();
    expect(screen.getByText(/Nothing can be changed or confirmed until it shows the revised round/)).toBeTruthy();
    const card = document.querySelector('[data-item="I-1"]') as HTMLElement;
    expect(screen.queryByRole('button', { name: /Send to the agent now/ })).toBeNull();
    expect(card.querySelector('.rb-vd')?.hasAttribute('inert')).toBe(true);
    const other = document.querySelector('[data-item="I-2"]') as HTMLElement;
    expect(other.querySelector('fieldset')?.hasAttribute('disabled')).toBe(true);
  });

  it('B6: a board locked after sending offers "Undo send", once, and it calls onUnsend; an open board has none', () => {
    const onUnsend = vi.fn();
    const { unmount } = show({ onSubmit: vi.fn(), onUnsend, revisionSent: true, submitted: true, initialFeedback: [{ item: 'I-1', kind: 'revision', reasons: [], note: '', timestamp: '' }] });
    fireEvent.click(screen.getByRole('button', { name: 'Undo send' }));
    expect(onUnsend).toHaveBeenCalledTimes(1);
    unmount();
    show({ onSubmit: vi.fn(), onUnsend });
    expect(screen.queryByRole('button', { name: 'Undo send' })).toBeNull();
  });
});
