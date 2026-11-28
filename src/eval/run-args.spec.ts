// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseEvalArgs } from './run';

describe('the eval arguments', () => {
  it('K7: the bare -- that pnpm forwards is ignored, so the usage line the command prints works as written', () => {
    const parsed = parseEvalArgs(['--', '--agent', 'omp', '--runs', '2'], {});
    expect(parsed.kind).toBe('eval');
    if (parsed.kind === 'eval') {
      expect(parsed.agents).toEqual(['omp']);
      expect(parsed.runs).toBe(2);
    }
  });
});
