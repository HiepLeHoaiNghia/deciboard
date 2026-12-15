// @vitest-environment node
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { enableRules, outdatedRuleFiles } from '../cli/enable';
import { item, option, roundOf } from '../core/lint-test-rounds';

import { noTargetWarning, qualityGate } from './quality-gate';

const previewed = roundOf([item('UI-1', { options: [option('a', 'A', { preview: { url: '/mock-a' } }), option('b', 'B')] })]);

describe('a preview with no page to show it on (#52)', () => {
  it('Q1: warns, naming the item, the option and the fix, when no --target is given', () => {
    for (const target of [undefined, null, '', '  ']) {
      const line = noTargetWarning(previewed, target);
      expect(line).toContain('[no-target]');
      expect(line).toContain('item UI-1, option "a"');
      expect(line).toContain('--target');
    }
  });

  it('Q2: says nothing with a target, for a state preview it still warns, and a round with no preview never does', () => {
    expect(noTargetWarning(previewed, 'http://127.0.0.1:3000/')).toBeUndefined();
    expect(noTargetWarning(roundOf([item('I-1', { options: [option('a', 'A', { preview: { state: '?x=1' } }), option('b')] })]), undefined)).toContain('item I-1');
    expect(noTargetWarning(roundOf(), undefined)).toBeUndefined();
    expect(noTargetWarning(roundOf([item('I-1', { options: [option('a', 'A', { preview: { image: 'x.png' } }), option('b')] })]), undefined)).toBeUndefined();
  });

  it('Q3: the quality gate carries it as a warning, never as a refusal', () => {
    const gate = qualityGate(previewed);
    expect(gate.refusal).toBeUndefined();
    expect(gate.warnings.some((line) => line.includes('[no-target]'))).toBe(true);
    expect(qualityGate(previewed, 'http://127.0.0.1:3000/').warnings.some((line) => line.includes('[no-target]'))).toBe(false);
  });

  it('Q4: a ui item with a selector and no --target is warned first, with the way out; "none" or a given target is not', () => {
    const ui = roundOf([item('UI-1', { kind: 'ui', target: '.btn-auth', options: [option('a', 'A', { preview: { url: '/mock-a' } }), option('b')] })]);
    const line = noTargetWarning(ui, undefined);
    expect(line).toContain('item UI-1 is a ui decision about ".btn-auth"');
    expect(line).toContain('--target <address of the running app>');
    expect(noTargetWarning(ui, 'http://127.0.0.1:3000/')).toBeUndefined();
    expect(noTargetWarning(roundOf([item('UI-1', { kind: 'ui', target: 'none' })]), undefined)).toBeUndefined();
  });
});

describe('rule files older than the package', () => {
  const withRules = (write: (dir: string) => void): string => {
    const dir = mkdtempSync(join(tmpdir(), 'deci-outdated-'));
    write(dir);
    return dir;
  };
  const warningsFor = (dir: string | undefined) => qualityGate(roundOf(), undefined, dir).warnings.filter((line) => line.includes('[rules-outdated]'));

  it('Q5: after `enable` nothing is outdated; with an older managed block the file is named and `npx deciboard enable` is the fix', () => {
    const fresh = withRules((dir) => enableRules({ targetDir: dir }));
    expect(outdatedRuleFiles(fresh)).toEqual([]);
    expect(warningsFor(fresh)).toEqual([]);

    const old = withRules((dir) => {
      enableRules({ targetDir: dir });
      const path = join(dir, 'CLAUDE.md');
      writeFileSync(path, readFileSync(path, 'utf8').replace('# Deciboard Decision Gate', '# Deciboard Decision Gate (old)'));
    });
    expect(outdatedRuleFiles(old)).toEqual(['CLAUDE.md']);
    const [line] = warningsFor(old);
    expect(line).toContain('CLAUDE.md');
    expect(line).not.toContain('AGENTS.md');
    expect(line).toContain('npx deciboard enable');
  });

  it('Q6: a folder with no rule file, a file with no managed block, and a call without a folder are never warned about', () => {
    const own = withRules((dir) => writeFileSync(join(dir, 'CLAUDE.md'), '# My own rules\n'));
    expect(outdatedRuleFiles(own)).toEqual([]);
    expect(outdatedRuleFiles(withRules(() => undefined))).toEqual([]);
    expect(warningsFor(undefined)).toEqual([]);
  });
});

describe('a picture that says it is a sketch', () => {
  const sketchOf = (fidelity: 'real' | 'sketch') =>
    roundOf([item('UI-1', { kind: 'ui', target: '.btn', fidelity, options: [option('a', 'A', { preview: { url: '/mock-a' } }), option('b')] })]);

  it('Q7: needs no --target (it is not claiming to be the app); one that says real still does', () => {
    expect(noTargetWarning(sketchOf('sketch'), undefined)).toBeUndefined();
    expect(noTargetWarning({ ...roundOf([item('UI-1', { options: [option('a', 'A', { preview: { url: '/mock-a' } }), option('b')] })]), fidelity: 'sketch' }, undefined)).toBeUndefined();
    expect(noTargetWarning(sketchOf('real'), undefined)).toContain('[no-target]');
  }); // plan-exempt — a small part of issue 15. living-docs-exempt — spec
}); // plan-exempt — a small part of issue 15. living-docs-exempt — spec
