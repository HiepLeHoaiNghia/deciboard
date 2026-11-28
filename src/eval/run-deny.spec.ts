// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseEvalArgs } from './run';

describe('the --deny option', () => {
  it('K9: --deny can be repeated, takes absolute folders, and is empty by default', () => {
    const none = parseEvalArgs(['--agent', 'omp'], {});
    expect(none.kind === 'eval' && none.deny).toEqual([]);

    const some = parseEvalArgs(['--agent', 'omp', '--deny', '/Users/me/notes', '--deny', '/Users/me/vault'], {});
    expect(some.kind === 'eval' && some.deny).toEqual(['/Users/me/notes', '/Users/me/vault']);

    const relative = parseEvalArgs(['--agent', 'omp', '--deny', 'notes'], {});
    expect(relative.kind).toBe('error');
    if (relative.kind === 'error') expect(relative.message).toMatch(/--deny.*absolute/i);
  });
});
