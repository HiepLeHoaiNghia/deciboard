import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../../core/lint-test-rounds';
import { fakeStore } from '../fake-store';

import { RoundActions } from './index';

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
    expect(bar.querySelectorAll('button')).toHaveLength(3);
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
});
