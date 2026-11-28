// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseEvalArgs } from './run';

describe('the --run-cost-usd option', () => {
  it('K10: defaults to 0.5, takes a positive number, and refuses anything else', () => {
    const normal = parseEvalArgs(['--agent', 'omp'], {});
    expect(normal.kind === 'eval' && normal.runCostUsd).toBe(0.5);
    const set = parseEvalArgs(['--agent', 'omp', '--run-cost-usd', '1.25'], {});
    expect(set.kind === 'eval' && set.runCostUsd).toBe(1.25);
    for (const bad of ['0', '-1', 'x']) {
      const refused = parseEvalArgs(['--agent', 'omp', '--run-cost-usd', bad], {});
      expect(refused.kind, bad).toBe('error');
      if (refused.kind === 'error') expect(refused.message).toContain('--run-cost-usd');
    }
  });
});
