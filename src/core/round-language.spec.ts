// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { roundOf } from './lint-test-rounds';
import { roundJsonSchema } from './round-json-schema';
import { validateRound } from './round-validate';

describe('the language of a round', () => {
  it('S1: a round without a language is valid and carries none', () => {
    const result = validateRound(roundOf());
    expect(result.ok && 'language' in result.round).toBe(false);
  });

  it('S1: en and vi are accepted and kept', () => {
    for (const language of ['en', 'vi']) {
      const result = validateRound({ ...roundOf(), language });
      expect(result.ok && result.round.language).toBe(language);
    }
  });

  it('S1: another language is refused, and the error names the field', () => {
    const result = validateRound({ ...roundOf(), language: 'fr' });
    expect(result.ok).toBe(false);
    expect(!result.ok && JSON.stringify(result)).toContain('language');
  });

  it('S1: the published JSON schema lists the two languages', () => {
    const schema = JSON.stringify(roundJsonSchema());
    expect(schema).toContain('"language"');
    expect(schema).toMatch(/"enum":\["en","vi"\]/);
  });
});
