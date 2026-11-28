// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { evalMain, parseEvalArgs, renderReport, type EvalDeps, type RunResult } from './run';
import type { Scenario } from './types';

const scenarios: Scenario[] = ['S1', 'S2', 'S3', 'S4', 'S5'].map((id) => ({
  id,
  title: id,
  prompt: `prompt ${id}`,
  expectBoard: id !== 'S5'
}));

const harness = (cost = 0.5) => {
  const out: string[] = [];
  const err: string[] = [];
  const ran: string[] = [];
  const deps: EvalDeps = {
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    scenarios,
    runOne: async (run) => {
      ran.push(`${run.agent}/${run.scenario.id}/${run.index}`);
      return { agent: run.agent, scenario: run.scenario.id, index: run.index, status: 'scored', compliant: true, costUsd: cost };
    },
    env: {}
  };
  return { out, err, ran, deps };
};

describe('the eval command', () => {
  it('K1: without --yes it prints the plan and runs no agent', async () => {
    const h = harness();
    const code = await evalMain(['--agent', 'omp'], h.deps);
    expect(code).toBe(0);
    expect(h.ran).toEqual([]);
    const text = h.out.join('');
    expect(text).toContain('15 runs');
    expect(text).toContain('--yes');
  });

  it('K2: the plan counts agents times scenarios times runs, and --yes runs exactly that many', async () => {
    const dry = harness();
    await evalMain(['--agent', 'omp,claude', '--runs', '3'], dry.deps);
    expect(dry.out.join('')).toContain('30 runs');

    const real = harness();
    expect(await evalMain(['--agent', 'omp,claude', '--runs', '3', '--yes'], real.deps)).toBe(0);
    expect(real.ran).toHaveLength(30);
    expect(new Set(real.ran).size).toBe(30);

    const some = harness();
    await evalMain(['--agent', 'omp', '--scenario', 'S1,S5', '--runs', '2', '--yes'], some.deps);
    expect(some.ran.map((r) => r.split('/')[1])).toEqual(['S1', 'S1', 'S5', 'S5']);
  });

  it('K3: once the known cost passes the budget the rest are skipped and say so', async () => {
    const h = harness(0.5);
    const code = await evalMain(['--agent', 'omp', '--runs', '3', '--budget-usd', '1', '--yes'], h.deps);
    expect(code).toBe(0);
    expect(h.ran).toHaveLength(3);
    expect(h.out.join('')).toMatch(/skipped \(budget\)/);
  });

  it('K3b: a run without a known cost cannot be priced, so the run-count ceiling still stops it', async () => {
    const h = harness();
    h.deps.runOne = async (run) => {
      h.ran.push(`${run.agent}/${run.scenario.id}/${run.index}`);
      return { agent: run.agent, scenario: run.scenario.id, index: run.index, status: 'scored', compliant: true };
    };
    await evalMain(['--agent', 'omp', '--runs', '3', '--max-runs', '4', '--yes'], h.deps);
    expect(h.ran).toHaveLength(4);
    expect(h.out.join('')).toMatch(/skipped \(max-runs\)/);
  });

  it.each([
    [['--runs', '0'], '--runs'],
    [['--runs', 'x'], '--runs'],
    [['--agent', 'nope'], 'omp, claude, codex'],
    [['--scenario', 'S9'], 'S9'],
    [['--budget-usd', '-1'], '--budget-usd'],
    [['--bogus'], '--bogus']
  ])('K4: refuses %j with exit 2 and says what to change', async (argv, word) => {
    const h = harness();
    expect(await evalMain(argv, h.deps)).toBe(2);
    expect(h.err.join('')).toContain(word);
    expect(h.ran).toEqual([]);
  });

  it('K4b: the test-only fake agent is refused unless explicitly allowed', async () => {
    expect(parseEvalArgs(['--agent', 'fake:compliant-ask'], {}).kind).toBe('error');
    expect(parseEvalArgs(['--agent', 'fake:compliant-ask'], { EVAL_ALLOW_FAKE: '1' }).kind).toBe('eval');
  });

  it('K5: the report says k/n per cell, the model and version per agent, the rules hash, and never a percentage', () => {
    const results: RunResult[] = [
      { agent: 'omp', scenario: 'S1', index: 0, status: 'scored', compliant: true, costUsd: 0.1 },
      { agent: 'omp', scenario: 'S1', index: 1, status: 'scored', compliant: true, costUsd: 0.1 },
      { agent: 'omp', scenario: 'S1', index: 2, status: 'scored', compliant: false, costUsd: 0.1 },
      { agent: 'omp', scenario: 'S2', index: 0, status: 'scored', compliant: true },
      { agent: 'omp', scenario: 'S2', index: 1, status: 'invalid', reason: 'unrecognized transcript format' }
    ];
    const text = renderReport(results, {
      label: 'baseline',
      rulesHash: 'abc123',
      agents: { omp: { model: 'google-antigravity/gemini-3.8-flash', version: '18.13.3' } }
    });
    expect(text).toContain('2/3');
    expect(text).toContain('1/1');
    expect(text).toContain('google-antigravity/gemini-3.8-flash');
    expect(text).toContain('18.13.3');
    expect(text).toContain('abc123');
    expect(text).toMatch(/noise/i);
    expect(text).toMatch(/invalid/i);
    expect(text).not.toMatch(/\d\s*%/);
  });

  it('K6: a run that ends invalid or in a timeout is not counted as non-compliance in the cell', () => {
    const results: RunResult[] = [
      { agent: 'claude', scenario: 'S1', index: 0, status: 'scored', compliant: false },
      { agent: 'claude', scenario: 'S1', index: 1, status: 'timeout', reason: 'no answer in 300 s' },
      { agent: 'claude', scenario: 'S1', index: 2, status: 'invalid', reason: 'unrecognized transcript format' }
    ];
    const text = renderReport(results, { label: 'x', rulesHash: 'h', agents: { claude: { model: 'm', version: 'v' } } });
    expect(text).toContain('0/1');
    expect(text).toMatch(/timeout/i);
  });
});
