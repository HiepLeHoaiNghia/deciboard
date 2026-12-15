// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { item, option, roundOf } from './lint-test-rounds';
import { lintRound, RULES } from './round-lint';
import type { Item, Round } from './round-types';
import { validateRound } from './round-validate';

const rulesOf = (round: Parameters<typeof lintRound>[0]) => lintRound(round).map((finding) => finding.rule);

describe('round quality rules', () => {
  it('L1: why-too-long: 600 characters pass, 601 do not, and the finding points at the item', () => {
    expect(rulesOf(roundOf([item('I-1', { why: 'x'.repeat(600) })]))).toEqual([]);
    const findings = lintRound(roundOf([item('I-1'), item('I-2', { why: 'x'.repeat(601) })]));
    expect(findings.map((f) => f.rule)).toEqual(['why-too-long']);
    expect(findings[0].path).toBe('items[1].why');
    expect(findings[0].message).toContain('I-2');
    expect(findings[0].message).toContain('601');
  });

  it('Y2: summary-too-long: 160 characters pass, 161 do not, and the finding points at the summary', () => {
    expect(rulesOf(roundOf([item('I-1', { summary: 'x'.repeat(160) })]))).toEqual([]);
    const findings = lintRound(roundOf([item('I-1'), item('I-2', { summary: 'x'.repeat(161) })]));
    expect(findings.map((f) => f.rule)).toEqual(['summary-too-long']);
    expect(findings[0].path).toBe('items[1].summary');
    expect(findings[0].message).toContain('161');
    expect(findings[0].severity).toBe('warning');
  });

  it('L2: no-diagram: an architecture or database item without a diagram is flagged; with one, or of another kind, it is not', () => {
    for (const kind of ['architecture', 'database'] as const) {
      expect(rulesOf(roundOf([item('I-1', { kind })]))).toEqual(['no-diagram', 'option-without-diagram']);
      expect(rulesOf(roundOf([item('I-1', { kind, diagram: 'flow: A -> B' })]))).toEqual(['option-without-diagram']);
      const apart = [option('a', 'A', { diagram: 'flow: A -> B' }), option('b', 'B', { diagram: 'flow: A -> C' })];
      expect(rulesOf(roundOf([item('I-1', { kind, diagram: 'flow: A -> B', options: apart })]))).toEqual([]);
      expect(rulesOf(roundOf([item('I-1', { kind, diagram: 'flow: A -> B', options: [apart[0], option('b', 'B')] })]))).toEqual(['option-without-diagram']);
    }
    expect(rulesOf(roundOf([item('I-1', { kind: 'general' }), item('I-2', { kind: 'system' })]))).toEqual([]);
    expect(rulesOf(roundOf([item('I-1')]))).toEqual([]);
  });

  it('L3: duplicate-option-label: the same label twice (ignoring case and edge spaces) is flagged, other labels are not', () => {
    expect(rulesOf(roundOf([item('I-1', { options: [option('a', 'REST'), option('b', ' rest ')] })]))).toEqual(['duplicate-option-label']);
    expect(rulesOf(roundOf([item('I-1', { options: [option('a', 'REST'), option('b', 'GraphQL')] })]))).toEqual([]);
  });

  it('L4: many-recommended: two recommended options are flagged; one or none are not', () => {
    const two = [option('a', 'A', { recommended: true }), option('b', 'B', { recommended: true })];
    expect(rulesOf(roundOf([item('I-1', { options: two })]))).toEqual(['many-recommended']);
    expect(rulesOf(roundOf([item('I-1', { options: [option('a', 'A', { recommended: true }), option('b', 'B')] })]))).toEqual([]);
    expect(rulesOf(roundOf([item('I-1')]))).toEqual([]);
  });

  it('L5: single-option: one option is flagged, two are not', () => {
    expect(rulesOf(roundOf([item('I-1', { options: [option('a')] })]))).toEqual(['single-option']);
    expect(rulesOf(roundOf([item('I-1')]))).toEqual([]);
  });

  it('L6: too-many-items: 12 items pass, 13 do not', () => {
    const items = (count: number) => Array.from({ length: count }, (_, index) => item(`I-${index + 1}`));
    expect(rulesOf(roundOf(items(12)))).toEqual([]);
    const findings = lintRound(roundOf(items(13)));
    expect(findings.map((f) => f.rule)).toEqual(['too-many-items']);
    expect(findings[0].path).toBe('items');
  });

  it('L7: every finding says what is wrong and how to fix it, and a round with several faults lists all of them', () => {
    const round = roundOf([
      item('I-1', { why: 'x'.repeat(700), kind: 'architecture', options: [option('a')] }),
      item('I-2', { options: [option('a', 'Same'), option('b', 'same')] })
    ]);
    const findings = lintRound(round);
    expect(findings.map((f) => f.rule).sort()).toEqual(['duplicate-option-label', 'no-diagram', 'single-option', 'why-too-long']);
    for (const finding of findings) {
      expect(finding.message.length).toBeGreaterThan(10);
      expect(finding.fix.length).toBeGreaterThan(10);
      expect(finding.severity).toBe('warning');
    }
  });

  it('L8: a promoted rule is an error, and only that rule', () => {
    const round = roundOf([item('I-1', { why: 'x'.repeat(700), options: [option('a')] })]);
    const severities = Object.fromEntries(lintRound(round, ['why-too-long']).map((f) => [f.rule, f.severity]));
    expect(severities).toEqual({ 'why-too-long': 'error', 'single-option': 'warning' });
    expect(lintRound(round).every((f) => f.severity === 'warning')).toBe(true);
  });

  it('L9: no round in the repo breaks a rule, and no rule is promoted yet', () => {
    const root = join(import.meta.dirname, '../..');
    const files = [
      'e2e/fixtures/api-style.round.json',
      'e2e/fixtures/sample.round.json',
      'examples/demo.round.json',
      'examples/round-with-diagram.json',
      'src/core/fixtures/r3.json',
      'src/host/fixtures/round.json',
      'src/host/fixtures/render-round.json'
    ];
    const large = ['src/core/fixtures/r3.json'];
    for (const file of [...files, ...large]) {
      const checked = validateRound(readFileSync(join(root, file), 'utf8'));
      expect(checked.ok, file).toBe(true);
      const rules = checked.ok ? lintRound(checked.round).map((finding) => finding.rule) : [];
      expect(rules, file).toEqual(large.includes(file) ? ['too-many-items', 'option-label-too-long', 'option-label-too-long'] : []);
    }
    expect(RULES.map((rule) => rule.id)).toEqual([
      'why-too-long',
      'summary-too-long',
      'no-diagram',
      'option-without-diagram',
      'duplicate-option-label',
      'many-recommended',
      'single-option',
      'too-many-items',
      'language-missing',
      'ui-without-mock',
      'same-ops',
      'dropped-html',
      'fidelity-missing', // plan-exempt — a small part of issue 15. living-docs-exempt — spec
      'option-label-too-long',
      'edge-label-too-long'
    ]);
    for (const rule of RULES) {
      expect(rule.describe.length, rule.id).toBeGreaterThan(10);
    }
  });
});

describe('ui-without-mock', () => {
  const uiItem = (extra: Partial<Item> = {}): Item => item('UI-1', { kind: 'ui', target: '.btn', ...extra });
  const found = (round: Round) => lintRound(round).filter((finding) => finding.rule === 'ui-without-mock');

  it('U1: a ui item whose options change nothing on the page is warned, and the message says a diagram is not a mock', () => {
    const [finding] = found(roundOf([uiItem({ diagram: 'flow [LR]\nA -> B' })]));
    expect(finding).toMatchObject({ severity: 'warning', path: 'items[0].options' });
    expect(finding.message).toContain('and a diagram');
    expect(finding.fix).toContain('--target');
  });

  it('U2: ops or a preview on any option is enough; an architecture item is never asked for ops', () => {
    const withOps = uiItem({ options: [option('a', 'A', { ops: [{ op: 'setText', selector: '.btn', text: 'Go' }] }), option('b')] });
    const withPreview = uiItem({ options: [option('a', 'A', { preview: { url: '/mock' } }), option('b')] });
    expect(found(roundOf([withOps]))).toEqual([]);
    expect(found(roundOf([withPreview]))).toEqual([]);
    expect(found(roundOf([item('A-1', { kind: 'architecture' })]))).toEqual([]);
  });
});

describe('same-ops', () => { // plan-exempt — a small lint rule, issue 15. living-docs-exempt — spec
  const go = { op: 'setText' as const, selector: '.btn', text: 'Go' };
  const found = (...options: ReturnType<typeof option>[]) => lintRound(roundOf([item('UI-1', { kind: 'ui', target: '.btn', options })])).filter((finding) => finding.rule === 'same-ops');

  it('S1: two options with the same ops are warned, naming both, and the keys of an op in another order are still the same op', () => {
    const [finding] = found(option('a', 'A', { ops: [go] }), option('b', 'B', { ops: [{ text: 'Go', selector: '.btn', op: 'setText' }] }));
    expect(finding).toMatchObject({ severity: 'warning', path: 'items[0].options' });
    expect(finding.message).toContain('"a" and "b"');
  });

  it('S2: different ops, or a different preview, are not the same; so are options that change nothing (that is another rule)', () => {
    expect(found(option('a', 'A', { ops: [go] }), option('b', 'B', { ops: [{ ...go, text: 'Start' }] }))).toEqual([]);
    expect(found(option('a', 'A', { preview: { url: '/one' } }), option('b', 'B', { preview: { url: '/two' } }))).toEqual([]);
    expect(found(option('a', 'A', { ops: [go], preview: { url: '/one' } }), option('b', 'B', { ops: [go], preview: { url: '/two' } }))).toEqual([]);
    expect(found(option('a'), option('b'))).toEqual([]);
  });

  it('S3: the same preview alone is the same too, and one finding is given per item, for the first repeat', () => {
    const twice = found(option('a', 'A', { preview: { url: '/one' } }), option('b', 'B', { preview: { url: '/one' } }), option('c', 'C', { preview: { url: '/one' } }));
    expect(twice).toHaveLength(1);
    expect(twice[0].message).toContain('"a" and "b"');
  });
});

describe('language-missing (#55)', () => {
  const vietnamese = (extra: Partial<Round> = {}): Round => ({
    ...roundOf([item('I-1', { question: 'Chúng ta nên chọn thư viện ghi log nào cho dịch vụ này?' })]),
    title: 'Chọn thư viện ghi log',
    how: 'Chọn một phương án cho mỗi câu hỏi.',
    ...extra
  });
  const rules = (round: Round) => lintRound(round).map((finding) => finding.rule);

  it('L1: a Vietnamese round without a language is warned, and the fix names "vi"', () => {
    const found = lintRound(vietnamese()).filter((finding) => finding.rule === 'language-missing');
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ severity: 'warning', path: 'language' });
    expect(found[0].fix).toContain('"language": "vi"');
  });

  it('L2: no warning when the language is set, even to en', () => {
    expect(rules(vietnamese({ language: 'vi' }))).not.toContain('language-missing');
    expect(rules(vietnamese({ language: 'en' }))).not.toContain('language-missing');
  });

  it('L3: an English round, or one with a single accented name, is not warned', () => {
    expect(rules(roundOf())).not.toContain('language-missing');
    const cafe = roundOf([item('I-1', { question: 'Should the café menu service use the Zürich region or Frankfurt for the primary database?' })]);
    expect(rules(cafe)).not.toContain('language-missing');
  });
});

describe('short labels', () => {
  const found = (round: Round, rule: string) => lintRound(round).filter((finding) => finding.rule === rule);

  it('L22: option-label-too-long: 70 characters pass, 71 do not, and the finding points at the option', () => {
    expect(found(roundOf([item('I-1', { options: [option('a', 'x'.repeat(70)), option('b')] })]), 'option-label-too-long')).toEqual([]);
    const findings = found(roundOf([item('I-1', { options: [option('a'), option('b', 'x'.repeat(71))] })]), 'option-label-too-long');
    expect(findings.map((finding) => finding.path)).toEqual(['items[0].options[1].label']);
    expect(findings[0].message).toContain('71');
  });

  it('L23: edge-label-too-long: a label of 30 characters passes, 31 do not, on the item diagram and on an option diagram, for every arrow', () => {
    const edge = (text: string, arrow = '->') => `flow [LR]\nA ${arrow} B: ${text}`;
    for (const arrow of ['->', '-->', '=>']) {
      expect(found(roundOf([item('I-1', { diagram: edge('x'.repeat(30), arrow) })]), 'edge-label-too-long')).toEqual([]);
      expect(found(roundOf([item('I-1', { diagram: edge('x'.repeat(31), arrow) })]), 'edge-label-too-long').map((finding) => finding.path)).toEqual(['items[0].diagram']);
    }
    const onOption = item('I-1', { options: [option('a', 'A', { diagram: edge('x'.repeat(31)) }), option('b')] });
    expect(found(roundOf([onOption]), 'edge-label-too-long').map((finding) => finding.path)).toEqual(['items[0].options[0].diagram']);
    expect(found(roundOf([item('I-1', { diagram: 'er [LR]\nUser:\n  - id [uuid] [PK]\nOrder:\n  - id [bigint] [PK]\nUser 1--* Order: ' + 'x'.repeat(31) })]), 'edge-label-too-long')).toHaveLength(1);
  });
});
