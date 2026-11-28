// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { Answers } from './round-types';
import { lifecycleOf, trailEntries } from './trail';

const at = '2026-11-10T09:00:00.000Z';
const answer = (value: string, note = '') => ({ answer: value, note, timestamp: '2026-11-09T00:00:00.000Z' });

describe('the trail of changed answers', () => {
  it('T1: changing an answer gives exactly one entry, with the old value, the new one and the time', () => {
    const before: Answers = { 'I-1': answer('a'), 'I-2': answer('b') };
    const after: Answers = { 'I-1': answer('b'), 'I-2': answer('b') };
    expect(trailEntries(before, after, at)).toEqual([{ item: 'I-1', from: 'a', to: 'b', at }]);
  });

  it('T1: the same answers give none, and so does a note that changed', () => {
    const before: Answers = { 'I-1': answer('a', 'old note') };
    expect(trailEntries(before, { 'I-1': answer('a', 'old note') }, at)).toEqual([]);
    expect(trailEntries(before, { 'I-1': answer('a', 'a new note') }, at)).toEqual([]);
  });

  it('T1: answering for the first time is not a change', () => {
    expect(trailEntries({}, { 'I-1': answer('a') }, at)).toEqual([]);
  });

  it('T1: an answer that is taken away is a change to null', () => {
    expect(trailEntries({ 'I-1': answer('a'), 'I-2': answer('b') }, { 'I-2': answer('b') }, at)).toEqual([{ item: 'I-1', from: 'a', to: null, at }]);
  });

  it('T1: several items give one entry each, in the order of the old answers; "no preference" is a value like another', () => {
    const before: Answers = { 'I-1': answer('a'), 'I-2': answer('b'), 'I-3': answer('c') };
    const after: Answers = { 'I-1': answer('x'), 'I-2': answer('b'), 'I-3': answer('none') };
    expect(trailEntries(before, after, at)).toEqual([
      { item: 'I-1', from: 'a', to: 'x', at },
      { item: 'I-3', from: 'c', to: 'none', at }
    ]);
  });
});

describe('the life of a round', () => {
  it('T2: open until it is answered, then answered', () => {
    expect(lifecycleOf(undefined, 'in-progress')).toBe('open');
    expect(lifecycleOf('open', 'in-progress')).toBe('open');
    expect(lifecycleOf('open', 'answered')).toBe('answered');
    expect(lifecycleOf(undefined, 'answered')).toBe('answered');
  });

  it('T2: a round that was answered and no longer is, is reopened; answered again it is answered', () => {
    expect(lifecycleOf('answered', 'in-progress')).toBe('reopened');
    expect(lifecycleOf('answered', 'revision-requested')).toBe('reopened');
    expect(lifecycleOf('reopened', 'in-progress')).toBe('reopened');
    expect(lifecycleOf('reopened', 'answered')).toBe('answered');
  });

  it('T2: a round that was never answered stays open when a revision is asked for', () => {
    expect(lifecycleOf('open', 'revision-requested')).toBe('open');
  });
});
