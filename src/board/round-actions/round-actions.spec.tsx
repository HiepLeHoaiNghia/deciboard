import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../../core/lint-test-rounds';
import { fakeStore } from '../fake-store';

import { RoundActions } from './index';

const round = roundOf([item('I-1')]);

describe('the round actions', () => {
  it('O1: Clear highlights goes straight to the store', () => {
    const store = fakeStore(round);
    render(<RoundActions round={round} store={store} explain={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear highlights' }));
    expect(store.clearHighlights).toHaveBeenCalledOnce();
  });

  it('O1: Clear answers needs a second press, and leaving the button takes the question back', () => {
    const store = fakeStore(round);
    render(<RoundActions round={round} store={store} explain={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear answers' }));
    expect(store.reset).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByRole('button', { name: 'Really clear every answer?' }));
    expect(screen.getByRole('button', { name: 'Clear answers' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear answers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Really clear every answer?' }));
    expect(store.reset).toHaveBeenCalledOnce();
  });

  it('S2: the actions are in a menu called Round that is closed until it is opened', () => {
    render(<RoundActions round={round} store={fakeStore(round)} explain={false} />);
    const menu = document.querySelector('details.rb-actions') as HTMLDetailsElement;
    expect(menu.open).toBe(false);
    expect(menu.querySelector('summary')?.textContent).toBe('Round');
    expect(menu.querySelectorAll('button')).toHaveLength(3);
  });

  it('S2: the one-line explanation of the three buttons shows only when asked for', () => {
    const { unmount } = render(<RoundActions round={round} store={fakeStore(round)} explain={false} />);
    expect(document.body.textContent).not.toMatch(/Clear answers starts the round again/);
    unmount();
    render(<RoundActions round={round} store={fakeStore(round)} explain />);
    expect(document.body.textContent).toMatch(/Clear answers starts the round again/);
  });
});
