import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';

import { ReviewBoard } from './review-board';

const round = roundOf([item('I-1', { diagram: 'flow [LR]\nA -> B' }), item('I-2', { diagram: 'flow [LR]\nC -> D' })]);
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
};

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});

describe('the stage follows the item being worked on (#52)', () => {
  it('F1: choosing an option of item 2 puts the stage on item 2, without a press on Show me', () => {
    render(<ReviewBoard round={round} layoutStorage={memory()} />);
    expect(screen.getByText(/Live Architecture & Data Flow · I-1/)).toBeTruthy();
    document.querySelectorAll('details.rb-section').forEach((d) => ((d as HTMLDetailsElement).open = true));
    const card = document.querySelector('[data-item="I-2"]') as HTMLElement;
    fireEvent.click(within(card).getByRole('radio', { name: /^A/ }));
    expect(screen.getByText(/Live Architecture & Data Flow · I-2/)).toBeTruthy();
    expect(screen.queryByText(/Live Architecture & Data Flow · I-1/)).toBeNull();
  });

  it('F2: stepping to another item in the rail moves the stage too', () => {
    render(<ReviewBoard round={round} layoutStorage={memory()} />);
    fireEvent.click(screen.getByRole('button', { name: /^I-2/ }));
    expect(screen.getByText(/Live Architecture & Data Flow · I-2/)).toBeTruthy();
  });
});
