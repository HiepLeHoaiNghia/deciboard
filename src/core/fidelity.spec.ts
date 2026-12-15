// living-docs-exempt — spec only; docs/round-quality.md describes the field. plan-exempt — a small part of issue 15
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { fidelityOf } from './fidelity';
import { item, roundOf } from './lint-test-rounds';

describe('fidelityOf', () => {
  it('F1: the item says first, then the round, else nothing', () => {
    const plain = item('I-1');
    expect(fidelityOf(roundOf([plain]), plain)).toBeUndefined();
    expect(fidelityOf({ ...roundOf([plain]), fidelity: 'sketch' }, plain)).toBe('sketch');
    expect(fidelityOf({ ...roundOf([plain]), fidelity: 'sketch' }, { ...plain, fidelity: 'real' })).toBe('real');
    expect(fidelityOf(roundOf([plain]), { ...plain, fidelity: 'sketch' })).toBe('sketch');
  });
});
