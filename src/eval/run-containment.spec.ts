// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseEvalArgs } from './run';

describe('the containment option', () => {
  it('K8: containment is on by default; switching it off is refused for a real agent and allowed only for a fake one', () => {
    const normal = parseEvalArgs(['--agent', 'omp'], {});
    expect(normal.kind === 'eval' && normal.containment).toBe(true);

    const real = parseEvalArgs(['--agent', 'omp', '--no-containment'], {});
    expect(real.kind).toBe('error');
    if (real.kind === 'error') expect(real.message).toContain('--no-containment');

    const fake = parseEvalArgs(['--agent', 'fake:peek', '--no-containment'], { EVAL_ALLOW_FAKE: '1' });
    expect(fake.kind === 'eval' && fake.containment).toBe(false);
  });
});
