import { describe, expect, it } from 'vitest';

import type { Answers, Round } from '../core/round-types';

import { nextPreview, previewOf } from './preview';

const item = (id: string, previews: Record<string, object>) => ({
  id,
  group: 'g',
  question: 'q',
  where: 'w',
  target: 'x',
  example: 'e',
  onScreen: 'o',
  effect: id,
  options: Object.keys(previews).map((value) => ({ value, label: value, preview: previews[value] }))
});
const round = {
  id: 'p',
  title: 't',
  how: 'h',
  noPreference: 'none',
  groups: [{ id: 'g', label: 'G', how: 'h' }],
  conflicts: [],
  items: [item('A', { a1: { url: '/one' }, a2: {} }), item('B', { b1: { state: '?view=x' }, b2: { image: '/p.png' } })]
} as unknown as Round;
const at = (answer: string, timestamp: string) => ({ answer, note: '', timestamp });

describe('previewOf', () => {
  it('is nothing while no chosen option has a preview', () => {
    expect(previewOf(round, {})).toBeNull();
    expect(previewOf(round, { A: at('a2', '2026-01-01T00:00:00Z'), B: at('none', '2026-01-01T00:00:01Z') })).toBeNull();
  });

  it('is the preview of the chosen option, with the item that asked for it', () => {
    expect(previewOf(round, { A: at('a1', '2026-01-01T00:00:00Z') })).toEqual({ itemId: 'A', url: '/one' });
    expect(previewOf(round, { B: at('b1', '2026-01-01T00:00:00Z') })).toEqual({ itemId: 'B', state: '?view=x' });
    expect(previewOf(round, { B: at('b2', '2026-01-01T00:00:00Z') })).toEqual({ itemId: 'B', image: '/p.png' });
  });

  it('the most recent answer wins when two items have a preview', () => {
    const answers: Answers = { A: at('a1', '2026-01-01T00:00:05Z'), B: at('b1', '2026-01-01T00:00:01Z') };
    expect(previewOf(round, answers)?.itemId).toBe('A');
  });
});

describe('nextPreview', () => {
  const first = at('a1', '2026-01-01T00:00:00Z');
  const second = at('b1', '2026-01-01T00:00:05Z');
  const shownByA = { itemId: 'A', url: '/one' };

  it('is the preview of the answers when nothing changed, as at the start', () => {
    expect(nextPreview(round, {}, {}, null)).toBeNull();
    expect(nextPreview(round, { A: first }, { A: first }, null)).toEqual(shownByA);
  });

  it('follows a real answer: the most recent one with a preview', () => {
    expect(nextPreview(round, { A: first }, { A: first, B: second }, shownByA)).toEqual({
      itemId: 'B',
      state: '?view=x'
    });
  });

  it('keeps what the frame shows when the answer that changed is "No preference"', () => {
    const none = at('none', '2026-01-01T00:00:09Z');
    expect(
      nextPreview(round, { A: first, B: second }, { A: first, B: none }, { itemId: 'B', state: '?view=x' })
    ).toEqual({
      itemId: 'B',
      state: '?view=x'
    });
    expect(nextPreview(round, { A: first }, { A: none }, shownByA)).toEqual(shownByA);
  });

  it('keeps it too when a note alone made the answer (an item first answered by its note)', () => {
    const note = at('none', '2026-01-01T00:00:09Z');
    expect(nextPreview(round, { A: first }, { A: first, B: note }, shownByA)).toEqual(shownByA);
  });

  it('a real answer that has no preview takes the frame back to the page itself', () => {
    expect(nextPreview(round, { A: first }, { A: at('a2', '2026-01-01T00:00:09Z') }, shownByA)).toBeNull();
  });
});
