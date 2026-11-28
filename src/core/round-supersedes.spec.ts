// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { roundOf } from './lint-test-rounds';
import { roundJsonSchema } from './round-json-schema';
import { validateRound } from './round-validate';

describe('meta.supersedes', () => {
  it('S1: it is a round id; without it the round is valid as before', () => {
    const named = validateRound({ ...roundOf(), meta: { project: 'acme', supersedes: 'r3' } });
    expect(named.ok && named.round.meta?.supersedes).toBe('r3');
    expect(validateRound({ ...roundOf(), meta: { project: 'acme' } }).ok).toBe(true);
  });

  it('S1: an empty text, or a number, is refused', () => {
    expect(validateRound({ ...roundOf(), meta: { supersedes: '' } }).ok).toBe(false);
    expect(validateRound({ ...roundOf(), meta: { supersedes: 3 } }).ok).toBe(false);
  });

  it('S1: the published JSON schema lists it among the meta properties', () => {
    const schema = roundJsonSchema() as { properties: Record<string, { properties?: Record<string, unknown> }> };
    expect(Object.keys(schema.properties.meta.properties ?? {})).toContain('supersedes');
  });
});
