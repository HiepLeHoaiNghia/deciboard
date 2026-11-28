// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { roundOf } from './lint-test-rounds';
import { roundJsonSchema } from './round-json-schema';
import { validateRound } from './round-validate';

const withMeta = (meta: unknown) => ({ ...roundOf(), meta });

describe('the meta of a round', () => {
  it('S1: a round without meta is valid, and carries no meta', () => {
    const result = validateRound(roundOf());
    expect(result.ok).toBe(true);
    expect(result.ok && 'meta' in result.round).toBe(false);
  });

  it('S2: all six fields are accepted, each optional', () => {
    const all = { project: 'acme', agent: 'claude', repo: 'acme', branch: 'feat/login', ticket: 'GH-12', createdAt: '2026-11-09T10:00:00.000Z' };
    const full = validateRound(withMeta(all));
    expect(full.ok && full.round.meta).toEqual(all);
    for (const key of Object.keys(all)) {
      const one = validateRound(withMeta({ [key]: (all as Record<string, string>)[key] }));
      expect(one.ok, key).toBe(true);
    }
    expect(validateRound(withMeta({})).ok).toBe(true);
  });

  it('S3: createdAt must be ISO 8601 with a zone; the error says how to fix it', () => {
    for (const bad of ['yesterday', '2026-11-09', '2026-11-09 10:00', '2026-13-40T10:00:00Z']) {
      const result = validateRound(withMeta({ createdAt: bad }));
      expect(result.ok, bad).toBe(false);
      expect(!result.ok && result.errors[0].path).toBe('$.meta.createdAt');
      expect(!result.ok && result.errors[0].fix).toMatch(/ISO 8601/);
    }
    expect(validateRound(withMeta({ createdAt: '2026-11-09T10:00:00+07:00' })).ok).toBe(true);
  });

  it('S4: an unknown field, or a value that is not a string, is refused', () => {
    expect(validateRound(withMeta({ colour: 'red' })).ok).toBe(false);
    expect(validateRound(withMeta({ project: 12 })).ok).toBe(false);
    expect(validateRound(withMeta({ project: '' })).ok).toBe(false);
  });

  it('S5: the published JSON Schema lists meta with its six properties', () => {
    const schema = roundJsonSchema() as { properties: Record<string, { properties?: Record<string, unknown> }> };
    expect(Object.keys(schema.properties.meta.properties ?? {}).sort()).toEqual(['agent', 'branch', 'createdAt', 'project', 'repo', 'supersedes', 'ticket']);
  });
});
