// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { lintRound } from '../core/round-lint';
import { validateRound } from '../core/round-validate';

const root = join(import.meta.dirname, '../..');

/** What is wrong with every round file in `folder`: a file that is not a valid round, or a rule it breaks. Nothing is excused. */
export function problemsIn(folder: string): string[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .flatMap((name) => {
      const checked = validateRound(readFileSync(join(folder, name), 'utf8'));
      if (!checked.ok) return [`${name}: not a valid round`];
      return lintRound(checked.round).map((finding) => `${name}: ${finding.rule} (${finding.message})`);
    });
}

describe('the rounds an agent can copy', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('X1: every round in examples/ and in e2e/fixtures/ is valid and breaks no quality rule', () => {
    expect(problemsIn(join(root, 'examples'))).toEqual([]);
    expect(problemsIn(join(root, 'e2e/fixtures'))).toEqual([]);
  });

  it('X1: both folders hold rounds (a scan of an empty folder proves nothing)', () => {
    expect(readdirSync(join(root, 'examples')).filter((name) => name.endsWith('.json')).length).toBeGreaterThan(0);
    expect(readdirSync(join(root, 'e2e/fixtures')).filter((name) => name.endsWith('.json')).length).toBeGreaterThan(0);
  });

  it('X2: the scan does catch a round that breaks a rule, and a file that is no round', () => {
    const dir = mkdtempSync(join(tmpdir(), 'deci-examples-'));
    made.push(dir);
    mkdirSync(join(dir, 'x'));
    const long = { id: 'x', title: 'X', how: 'h', noPreference: 'none', groups: [{ id: 'g', label: 'G', how: 'h' }], items: [{ id: 'I-1', group: 'g', question: 'Q?', where: 'w', example: 'e', onScreen: 'o', kind: 'architecture', why: 'y'.repeat(700), options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }] };
    writeFileSync(join(dir, 'long.json'), JSON.stringify(long));
    writeFileSync(join(dir, 'broken.json'), '{"id": 1}');
    const found = problemsIn(dir);
    expect(found.some((line) => line.startsWith('long.json: why-too-long'))).toBe(true);
    expect(found.some((line) => line.startsWith('long.json: no-diagram'))).toBe(true);
    expect(found).toContain('broken.json: not a valid round');
  });
});
