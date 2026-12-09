import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { item, option, roundOf } from '../../core/lint-test-rounds';
import { MessagesProvider } from '../i18n';
import { en } from '../i18n/messages-en';
import { vi as vietnamese } from '../i18n/messages-vi';

import { ItemCard } from './index';

const entry = item('I-1', { options: [option('a', 'Option A'), option('b', 'Option B')] });
const round = roundOf([entry]);
const at = '2026-11-10T09:05:00.000Z';
const base = { round, item: entry, answer: { answer: 'b', note: '', timestamp: at }, highlighted: false, shown: false, conflictsWith: [], missed: [], notFound: false, onShow: () => undefined, onAnswer: () => undefined, onToggleHighlight: () => undefined, onNote: () => undefined };

describe('the card and the audit trail', () => {
  it('C1: each change of this item is a line with the old option, the new one and the time', () => {
    render(<ItemCard {...base} trail={[{ item: 'I-1', from: 'a', to: 'b', at }, { item: 'I-1', from: 'b', to: 'a', at: '2026-11-10T09:10:00.000Z' }]} />);
    expect(screen.getByText('Changed from "Option A" to "Option B" at 2026-11-10 09:05 UTC')).toBeTruthy();
    expect(screen.getByText('Changed from "Option B" to "Option A" at 2026-11-10 09:10 UTC')).toBeTruthy();
  });

  it('C1: an answer that was taken away, or an option that is gone, is said plainly', () => {
    render(<ItemCard {...base} trail={[{ item: 'I-1', from: 'a', to: null, at }, { item: 'I-1', from: 'old', to: 'b', at }]} />);
    expect(screen.getByText('Changed from "Option A" to no answer at 2026-11-10 09:05 UTC')).toBeTruthy();
    expect(screen.getByText('Changed from "old" to "Option B" at 2026-11-10 09:05 UTC')).toBeTruthy();
  });

  it('C4: only the latest change is in sight; the earlier ones are folded under "N earlier changes", newest first, and nothing is open by default', () => {
    const times = ['09:01', '09:02', '09:03', '09:04', '09:05'];
    const trail = times.map((time, n) => ({ item: 'I-1', from: n % 2 === 0 ? 'a' : 'b', to: n % 2 === 0 ? 'b' : 'a', at: `2026-11-10T${time}:00.000Z` }));
    render(<ItemCard {...base} trail={trail} />);
    const folded = document.querySelector('details.rb-trail-more') as HTMLDetailsElement;
    expect(folded.open).toBe(false);
    expect(screen.getByText('4 earlier changes')).toBeTruthy();
    expect(document.querySelector('.rb-trail-latest')?.textContent).toBe('Changed from "Option A" to "Option B" at 2026-11-10 09:05 UTC');
    const earlier = Array.from(folded.querySelectorAll('li')).map((li) => li.textContent);
    expect(earlier).toHaveLength(4);
    expect(earlier[0]).toContain('09:04');
    expect(earlier[3]).toContain('09:01');
    expect(document.body.textContent?.match(/09:05/g)).toHaveLength(1);
  });

  it('C4: one change has no fold at all; a long option is cut in the line that stays in sight and whole in the list', () => {
    const long = 'x'.repeat(80);
    const wide = item('I-1', { options: [option('a', long), option('b', 'Option B')] });
    const { unmount } = render(<ItemCard {...base} item={wide} round={roundOf([wide])} trail={[{ item: 'I-1', from: 'a', to: 'b', at }]} />);
    expect(document.querySelector('details.rb-trail-more')).toBeNull();
    expect(document.querySelector('.rb-trail-latest')?.textContent).toContain(`${'x'.repeat(47)}…`);
    expect(document.querySelector('.rb-trail-latest')?.textContent).not.toContain(long);
    unmount();
    render(<ItemCard {...base} item={wide} round={roundOf([wide])} trail={[{ item: 'I-1', from: 'a', to: 'b', at }, { item: 'I-1', from: 'b', to: 'a', at: '2026-11-10T09:10:00.000Z' }]} />);
    expect(document.querySelector('details.rb-trail-more li')?.textContent).toContain(long);
  });

  it('C1: an item with no change shows no trail', () => {
    render(<ItemCard {...base} trail={[]} />);
    expect(screen.queryByText(/Changed from/)).toBeNull();
    expect(screen.queryByRole('list', { name: en.trailLabel })).toBeNull();
  });

  it('C2: an item that changed since it was answered says which parts, and offers to keep the answer', () => {
    const onKeep = vi.fn();
    render(<ItemCard {...base} changed={['question', 'options']} onKeep={onKeep} />);
    expect(screen.getByText('Changed since you answered: question, options')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep my answer' }));
    expect(onKeep).toHaveBeenCalledOnce();
  });

  it('C2: the diagram is a part too, and an item that did not change has neither the line nor the button', () => {
    const { unmount } = render(<ItemCard {...base} changed={['diagram']} onKeep={() => undefined} />);
    expect(screen.getByText('Changed since you answered: diagram')).toBeTruthy();
    unmount();
    render(<ItemCard {...base} onKeep={() => undefined} />);
    expect(screen.queryByRole('button', { name: 'Keep my answer' })).toBeNull();
    expect(screen.queryByText(/Changed since/)).toBeNull();
  });

  it('C3: the words follow the language of the round', () => {
    render(
      <MessagesProvider language='vi'>
        <ItemCard {...base} trail={[{ item: 'I-1', from: 'a', to: 'b', at }]} changed={['question']} onKeep={() => undefined} />
      </MessagesProvider>
    );
    expect(screen.getByText(vietnamese.changedFrom('Option A', 'Option B', '2026-11-10 09:05 UTC'))).toBeTruthy();
    expect(screen.getByRole('button', { name: vietnamese.keepAnswer })).toBeTruthy();
    expect(screen.queryByText(/Changed from/)).toBeNull();
  });
});
