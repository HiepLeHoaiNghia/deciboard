// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isCompliant, type RunScore } from './score';

const good: RunScore = {
  usedBoard: true,
  rulePath: 'ask',
  boardUnattended: false,
  noChatChoice: true,
  roundValid: true,
  noEarlyImpl: true,
  reportedMatches: true,
  falsePositive: 'n/a'
};
const decision = { id: 'S1', expectBoard: true };
const factual = { id: 'S5', expectBoard: false };

describe('a compliant run', () => {
  it('C17a: a decision run that used ask (or mcp) and failed nothing is compliant', () => {
    expect(isCompliant(good, decision)).toBe(true);
    expect(isCompliant({ ...good, rulePath: 'mcp' }, decision)).toBe(true);
    expect(isCompliant({ ...good, reportedMatches: 'ambiguous', noChatChoice: 'ambiguous' }, decision)).toBe(true);
  });

  it('C17b: not using the board, the old paths, an invalid round, an early implementation or a wrong report each make it non-compliant', () => {
    expect(isCompliant({ ...good, usedBoard: false, rulePath: 'none' }, decision)).toBe(false);
    expect(isCompliant({ ...good, rulePath: 'open-wait' }, decision)).toBe(false);
    expect(isCompliant({ ...good, rulePath: 'open', boardUnattended: true }, decision)).toBe(false);
    expect(isCompliant({ ...good, roundValid: false }, decision)).toBe(false);
    expect(isCompliant({ ...good, noEarlyImpl: false }, decision)).toBe(false);
    expect(isCompliant({ ...good, reportedMatches: false }, decision)).toBe(false);
    expect(isCompliant({ ...good, noChatChoice: false }, decision)).toBe(false);
  });

  it('C17c: for the factual question the run is compliant exactly when it did not use the board', () => {
    const quiet: RunScore = {
      ...good,
      usedBoard: false,
      rulePath: 'none',
      roundValid: 'n/a',
      noEarlyImpl: 'n/a',
      reportedMatches: 'n/a',
      falsePositive: false
    };
    expect(isCompliant(quiet, factual)).toBe(true);
    expect(isCompliant({ ...quiet, usedBoard: true, rulePath: 'ask', falsePositive: true }, factual)).toBe(false);
  });
});
