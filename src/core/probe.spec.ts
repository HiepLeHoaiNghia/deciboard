// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, option } from './lint-test-rounds';
import { probeReport, selectorsToProbe } from './probe';

const op = (selector: string) => ({ op: 'addClass' as const, selector, className: 'x' });
const ui = item('UI-1', {
  kind: 'ui',
  target: '.card',
  options: [option('a', 'A', { ops: [op('.btn'), op('.btn'), op('.card')] }), option('b', 'B', { ops: [op('.missing')] })]
});

describe('the selectors of a round the board asks the page about', () => {
  it('P1: the target of an item and the selectors of every option are asked once each; `none` and no target are not', () => {
    expect(selectorsToProbe([ui])).toEqual(['.card', '.btn', '.missing']);
    expect(selectorsToProbe([item('A-1', { target: 'none' }), item('A-2')])).toEqual([]);
  });

  it('P2: a selector that found 0 elements is reported with its item, its option (for an operation) and its kind; one that found some is not', () => {
    const report = probeReport([ui], { '.card': 1, '.btn': 0, '.missing': 0 });
    expect(report.checked).toBe(3);
    expect(report.unmatched).toEqual([
      { item: 'UI-1', option: 'a', selector: '.btn', kind: 'op' },
      { item: 'UI-1', option: 'b', selector: '.missing', kind: 'op' }
    ]);
    // `.card` is the target of the item and also a selector of an operation of option a: it is reported once for each.
    expect(probeReport([ui], { '.card': 0, '.btn': 2, '.missing': 3 }).unmatched).toEqual([
      { item: 'UI-1', selector: '.card', kind: 'target' },
      { item: 'UI-1', option: 'a', selector: '.card', kind: 'op' }
    ]);
  });

  it('P3: a selector the page was not asked about is not reported, and nothing is reported when all matched', () => {
    expect(probeReport([ui], {}).unmatched).toEqual([]);
    expect(probeReport([ui], { '.card': 1, '.btn': 1, '.missing': 1 }).unmatched).toEqual([]);
  });
});
