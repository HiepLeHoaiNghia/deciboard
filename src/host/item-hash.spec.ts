// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, option } from '../core/lint-test-rounds';

import { itemHashOf } from './item-hash';

describe('itemHashOf', () => {
  it('H1: the same item gives the same hash, and a change to the question or to an option gives another', () => {
    const base = item('I-1');
    expect(itemHashOf(base)).toBe(itemHashOf(item('I-1')));
    expect(itemHashOf(base)).toMatch(/^[0-9a-f]{16}$/);
    expect(itemHashOf({ ...base, question: 'Another question?' })).not.toBe(itemHashOf(base));
    expect(itemHashOf({ ...base, options: [option('a'), option('b', 'Changed')] })).not.toBe(itemHashOf(base));
    expect(itemHashOf({ ...base, diagram: 'flow: A -> B' })).not.toBe(itemHashOf(base));
  });

  it('H2: the order of the keys does not matter', () => {
    const base = item('I-1', { why: 'because' });
    const shuffled = Object.fromEntries(Object.entries(base).reverse()) as typeof base;
    expect(itemHashOf(shuffled)).toBe(itemHashOf(base));
    const nested = { ...base, options: base.options.map((entry) => Object.fromEntries(Object.entries(entry).reverse()) as typeof entry) };
    expect(itemHashOf(nested)).toBe(itemHashOf(base));
  });
});
