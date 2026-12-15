// living-docs-exempt — spec only; docs/round-quality.md describes the rule. plan-exempt — a small part of issue 15
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, option, roundOf } from './lint-test-rounds';
import { lintRound } from './round-lint';
import type { Item, Round } from './round-types';

const ui = (extra: Partial<Item> = {}): Item => item('UI-1', { kind: 'ui', target: '.btn', options: [option('a', 'A', { ops: [{ op: 'hide', selector: '.x' }] }), option('b')], ...extra });
const found = (round: Round) => lintRound(round).filter((finding) => finding.rule === 'fidelity-missing');

describe('fidelity-missing', () => {
  it('Y1: a ui item that says nothing about its picture, on an item and a round that say nothing, is a warning at the item', () => {
    const [finding] = found(roundOf([ui()]));
    expect(finding).toMatchObject({ severity: 'warning', path: 'items[0]' });
    expect(finding.message).toContain('UI-1');
    expect(finding.fix).toContain('"fidelity": "real"');
  });

  it('Y2: the item or the round saying real or sketch silences it', () => {
    expect(found(roundOf([ui({ fidelity: 'real' })]))).toEqual([]);
    expect(found({ ...roundOf([ui()]), fidelity: 'sketch' })).toEqual([]);
  });

  it('Y3: an item that is not a ui decision, or that outlines nothing (target none), is not asked', () => {
    expect(found(roundOf([item('G-1', { kind: 'general' })]))).toEqual([]);
    expect(found(roundOf([ui({ target: 'none' })]))).toEqual([]);
  });
});
