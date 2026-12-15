import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ItemRail, type RailItem } from './index';

const items: RailItem[] = [
  { id: 'I-1', title: 'Which store?', group: 'a', status: 'answered' },
  { id: 'I-2', title: 'Which queue?', group: 'a', status: 'unanswered' },
  { id: 'I-3', title: 'Which cache?', group: 'b', status: 'conflict' },
  { id: 'I-4', title: 'Which log?', group: 'b', status: 'unanswered' }
];
const show = (over: Partial<Parameters<typeof ItemRail>[0]> = {}) => {
  const onSelect = vi.fn();
  render(<ItemRail items={items} current={null} onSelect={onSelect} {...over} />);
  return onSelect;
};
const press = (key: string, target: Element | Document = document, init: KeyboardEventInit = {}) => fireEvent.keyDown(target, { key, ...init });

describe('the item rail', () => {
  it('R1: it lists every item with its id, its question as the tooltip and a status that is a mark and a word, not only a colour', () => {
    show();
    expect(screen.getAllByRole('button', { name: /^I-\d/ })).toHaveLength(4);
    const conflict = screen.getByRole('button', { name: /I-3/ });
    expect(conflict.getAttribute('title')).toBe('I-3 · Which cache?');
    expect(conflict.getAttribute('data-status')).toBe('conflict');
    expect(conflict.textContent).toContain('!');
    expect(conflict.textContent).toContain('conflict');
    expect(screen.getByRole('button', { name: /I-1/ }).textContent).toContain('answered');
    expect(screen.getByRole('button', { name: /I-2/ }).textContent).toContain('not answered');
  });

  it('R1b: a changed item has its own mark (≠) and word, it counts as left, and "Unanswered only" keeps it', () => { // living-docs-exempt — spec, issue #15
    const withChanged: RailItem[] = [{ id: 'I-1', title: 'Which store?', group: 'a', status: 'changed' }, { id: 'I-2', title: 'Which queue?', group: 'a', status: 'answered' }];
    render(<ItemRail items={withChanged} current={null} onSelect={vi.fn()} />);
    const changed = screen.getByRole('button', { name: /I-1/ });
    expect(changed.getAttribute('data-status')).toBe('changed');
    expect(changed.textContent).toContain('≠');
    expect(changed.textContent).toContain('changed since you answered');
    expect(screen.getByText('1 left')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Unanswered only' }));
    expect(screen.getByRole('button', { name: /I-1/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /I-2/ })).toBeNull();
  });

  it('R2: it says how many are left, or that everything is answered', () => {
    const { unmount } = render(<ItemRail items={items} current={null} onSelect={vi.fn()} />);
    expect(screen.getByText('3 left')).toBeTruthy();
    unmount();
    render(<ItemRail items={items.map((entry) => ({ ...entry, status: 'answered' }))} current={null} onSelect={vi.fn()} />);
    expect(screen.getByText('All answered')).toBeTruthy();
  });

  it('R3: "Unanswered only" hides the answered items, and turning it off shows them again', () => {
    show();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Unanswered only' }));
    expect(screen.queryByRole('button', { name: /I-1/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^I-\d/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Unanswered only' }));
    expect(screen.getByRole('button', { name: /I-1/ })).toBeTruthy();
  });

  it('R4: pressing an item selects it, and the current one is marked', () => {
    const onSelect = show({ current: 'I-2' });
    expect(screen.getByRole('button', { name: /I-2/ }).getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('button', { name: /I-1/ }).getAttribute('aria-current')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /I-4/ }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('I-4');
  });

  it('R5: j goes to the next item and k to the previous one, without wrapping', () => {
    const onSelect = show({ current: 'I-2' });
    press('j');
    expect(onSelect).toHaveBeenLastCalledWith('I-3');
    press('k');
    expect(onSelect).toHaveBeenLastCalledWith('I-1');
  });

  it('R5: at either end j and k do nothing; with nothing current, j goes to the first item', () => {
    const last = show({ current: 'I-4' });
    press('j');
    expect(last).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    const none = show({ current: null });
    press('j');
    expect(none).toHaveBeenLastCalledWith('I-1');
  });

  it('R5: typing j in a note field, an input or a select, or with Ctrl, Meta or Alt held, goes nowhere', () => {
    const onSelect = show({ current: 'I-2' });
    for (const tag of ['textarea', 'input', 'select']) {
      const field = document.body.appendChild(document.createElement(tag));
      press('j', field);
      field.remove();
    }
    press('j', document, { ctrlKey: true });
    press('j', document, { metaKey: true });
    press('j', document, { altKey: true });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('R6: with the filter on and the current item answered (hidden), j goes to the first item still shown', () => {
    const onSelect = show({ current: 'I-1' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Unanswered only' }));
    press('j');
    expect(onSelect).toHaveBeenLastCalledWith('I-2');
  });
});
