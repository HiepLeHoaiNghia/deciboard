// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { REASONS, sanitizeFeedback } from './feedback';
import { item, roundOf } from './lint-test-rounds';

const round = roundOf([item('I-1'), item('I-2')]);
const at = '2026-11-09T10:00:00.000Z';

describe('sanitizeFeedback', () => {
  it('lists the six reasons of the issue', () => {
    expect(REASONS).toEqual([
      'Unclear wording',
      'Diagram not understandable',
      'Options do not fit',
      'Missing an option',
      'Needs an example',
      'Other'
    ]);
  });

  it('S2: keeps a well formed request, with its reasons, its note and its time', () => {
    const given = { item: 'I-1', kind: 'revision', reasons: ['Unclear wording', 'Needs an example'], note: 'show a diagram', timestamp: at };
    expect(sanitizeFeedback(round, [given])).toEqual([given]);
  });

  it('S2: drops a request for an item the round does not have, and one that is not a revision', () => {
    const entries = [
      { item: 'GHOST', kind: 'revision', reasons: [], note: '', timestamp: at },
      { item: 'I-1', kind: 'other', reasons: [], note: '', timestamp: at },
      { item: 'I-2', kind: 'revision', reasons: [], note: '', timestamp: at }
    ];
    expect(sanitizeFeedback(round, entries).map((entry) => entry.item)).toEqual(['I-2']);
  });

  it('S2: drops a reason that is not one of the six, keeps each once, and turns a missing note into an empty one', () => {
    const [entry] = sanitizeFeedback(round, [{ item: 'I-1', kind: 'revision', reasons: ['Other', 'Other', 'Because', 7], timestamp: at }]);
    expect(entry.reasons).toEqual(['Other']);
    expect(entry.note).toBe('');
  });

  it('S2: keeps the item hash the host wrote, and nothing else that is not part of a request', () => {
    const [entry] = sanitizeFeedback(round, [{ item: 'I-1', kind: 'revision', reasons: [], note: '', timestamp: at, itemHash: 'abc123', extra: 'x' }]);
    expect(entry).toEqual({ item: 'I-1', kind: 'revision', reasons: [], note: '', timestamp: at, itemHash: 'abc123' });
  });

  it('S2: one request per item: the latest of two for the same item wins', () => {
    const first = { item: 'I-1', kind: 'revision', reasons: ['Other'], note: 'a', timestamp: at };
    const second = { ...first, note: 'b' };
    expect(sanitizeFeedback(round, [first, second])).toEqual([second]);
  });

  it('S2: anything that is not a list gives nothing', () => {
    for (const bad of [undefined, null, 'x', 3, {}]) {
      expect(sanitizeFeedback(round, bad)).toEqual([]);
    }
  });
});
