// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, roundOf } from './lint-test-rounds';
import { roundJsonSchema } from './round-json-schema';
import { validateRound } from './round-validate';

describe('the summary of an item', () => {
  it('Y1: a short summary is valid, and a round without one is valid and unchanged', () => {
    const withSummary = validateRound(roundOf([item('I-1', { summary: 'Pick the store.' })]));
    expect(withSummary.ok && withSummary.round.items[0].summary).toBe('Pick the store.');
    const without = validateRound(roundOf());
    expect(without.ok && 'summary' in without.round.items[0]).toBe(false);
  });

  it('Y1: a summary over 160 characters is still valid (validate warns, it does not refuse)', () => {
    expect(validateRound(roundOf([item('I-1', { summary: 'x'.repeat(200) })])).ok).toBe(true);
  });

  it('Y1: a blank summary is refused', () => {
    for (const blank of ['', '   ']) {
      const result = validateRound(roundOf([item('I-1', { summary: blank })]));
      expect(result.ok, JSON.stringify(blank)).toBe(false);
      expect(!result.ok && result.errors[0].path).toBe('$.items[0].summary');
    }
  });

  it('Y1: the published JSON Schema lists summary on an item', () => {
    const schema = roundJsonSchema() as { properties: { items: { items: { properties: Record<string, unknown> } } } };
    expect(Object.keys(schema.properties.items.items.properties)).toContain('summary');
  });
});
