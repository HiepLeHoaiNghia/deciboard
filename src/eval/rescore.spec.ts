// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { rescoreRun } from './rescore';
import { parseEvalArgs, type RunResult } from './run';
import type { Scenario } from './types';

const scenario: Scenario = { id: 'S1', title: 't', prompt: 'p', expectBoard: true };
const raw = readFileSync(join(import.meta.dirname, 'fixtures/claude-ask.jsonl'), 'utf8');

const saved: RunResult = {
  agent: 'claude',
  scenario: 'S1',
  index: 0,
  status: 'scored',
  compliant: false,
  costUsd: 0.07,
  score: {
    usedBoard: true,
    rulePath: 'ask',
    boardUnattended: false,
    noChatChoice: true,
    roundValid: true,
    noEarlyImpl: false,
    reportedMatches: 'ambiguous',
    falsePositive: 'n/a'
  },
  decisions: [{ item: 'A-1', answer: 'none', label: 'No preference, you decide', otherLabels: ['REST', 'GraphQL'] }]
};

describe('rescoring a saved run', () => {
  it('R1: the current scorer is applied to the saved transcript and the saved decisions; cost and identity are kept', () => {
    const again = rescoreRun(saved, raw, scenario);
    expect(again.score?.noEarlyImpl).toBe(true);
    expect(again.score?.reportedMatches).toBe(true);
    expect(again.compliant).toBe(true);
    expect(again.costUsd).toBe(0.07);
    expect(again.agent).toBe('claude');
  });

  it('R2: a run that was never scored (timeout, invalid) is returned untouched, and a transcript that no longer parses is invalid with a reason', () => {
    const timeout: RunResult = { agent: 'claude', scenario: 'S1', index: 1, status: 'timeout', reason: 'no end' };
    expect(rescoreRun(timeout, raw, scenario)).toEqual(timeout);
    const broken = rescoreRun(saved, 'not a transcript', scenario);
    expect(broken.status).toBe('invalid');
    expect(broken.reason).toBeTruthy();
  });

  it('K11: --rescore takes a results folder', () => {
    const parsed = parseEvalArgs(['--rescore', '/tmp/results'], {});
    expect(parsed.kind === 'eval' && parsed.rescore).toBe('/tmp/results');
    expect(parseEvalArgs(['--rescore'], {}).kind).toBe('error');
  });
});
