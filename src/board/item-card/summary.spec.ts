// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { SUMMARY_LIMIT, summaryOf } from './summary';

describe('summaryOf', () => {
  it('U1: a summary of the item is used as it is, and nothing is held back', () => {
    expect(summaryOf({ summary: 'Pick a store', why: 'A long reason. And more.' })).toEqual({ text: 'Pick a store', more: null });
  });

  it('U2: without one it is the first sentence of why, and the rest is kept for Show more; together they are the whole why', () => {
    const why = 'We need a store that survives restarts. It must also scale. Redis does both.';
    const result = summaryOf({ why });
    expect(result).toEqual({ text: 'We need a store that survives restarts.', more: 'It must also scale. Redis does both.' });
    expect(`${result.text} ${result.more}`).toBe(why);
  });

  it('U3: a first sentence longer than the limit is cut at a space with an ellipsis, and the cut-off words are not lost', () => {
    const why = `${'word '.repeat(60).trim()}. Then something else.`;
    const result = summaryOf({ why });
    expect(result.text?.length).toBeLessThanOrEqual(SUMMARY_LIMIT);
    expect(result.text?.endsWith('…')).toBe(true);
    const shown = (result.text ?? '').slice(0, -1);
    expect(`${shown} ${result.more}`.replace(/\s+/g, ' ')).toBe(why);
  });

  it('U4: with neither a summary nor a why there is nothing to show', () => {
    expect(summaryOf({})).toEqual({ text: null, more: null });
    expect(summaryOf({ why: '   ' })).toEqual({ text: null, more: null });
  });

  it('U5: a why of one short sentence has nothing more to show', () => {
    expect(summaryOf({ why: 'Only one short sentence.' })).toEqual({ text: 'Only one short sentence.', more: null });
    expect(summaryOf({ why: 'No final stop' })).toEqual({ text: 'No final stop', more: null });
  });

  it('U6: a full stop inside a number or a name is not the end of the sentence; a question mark and an exclamation mark are', () => {
    expect(summaryOf({ why: 'Version 2.0 is fine. Use it.' }).text).toBe('Version 2.0 is fine.');
    expect(summaryOf({ why: 'Is it safe? Yes, it is.' })).toEqual({ text: 'Is it safe?', more: 'Yes, it is.' });
    expect(summaryOf({ why: 'Stop now! Then go.' }).text).toBe('Stop now!');
  });

  it('U7: the measured case: a 977-character why gives a summary of at most 160 characters', () => {
    const why = `${'This is a long reason that keeps going without a stop '.repeat(18).trim()}. And one more.`;
    expect(why.length).toBeGreaterThan(900);
    expect(summaryOf({ why }).text?.length).toBeLessThanOrEqual(SUMMARY_LIMIT);
  });
});
