// living-docs-exempt — spec only; docs/item-steps.md describes the steps. plan-exempt — a small part of issue 15
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, option, roundOf } from './lint-test-rounds';
import { BOARD_SOURCE, fromBoard, type PanelToPage, withSteps } from './messages';
import { probeReport, selectorsToProbe } from './probe';
import { validateRound } from './round-validate';

const steps = [{ type: 'input[type=text]', text: 'giao hang' }, { click: 'aside button:nth-of-type(2)' }];
const withStepsItem = item('UI-1', { kind: 'ui', target: '.list', steps, options: [option('a', 'A', { ops: [{ op: 'hide', selector: '.row' }] }), option('b')] });
const apply = (itemId: string): PanelToPage => ({ type: 'applyOps', itemId, ops: [{ op: 'hide', selector: '.row' }] });

describe('item steps', () => {
  it('K1: the schema takes a click and a type, refuses anything else, an empty list, and more than 10', () => {
    const ok = (value: unknown) => validateRound(JSON.stringify({ ...roundOf([item('I-1')]), items: [{ ...item('I-1'), steps: value }] })).ok;
    expect(ok(steps)).toBe(true);
    expect(ok([])).toBe(false);
    expect(ok([{ click: '.a', text: 'x' }])).toBe(false);
    expect(ok([{ type: '.a' }])).toBe(false);
    expect(ok([{ press: 'Enter' }])).toBe(false);
    expect(ok(Array.from({ length: 11 }, () => ({ click: '.a' })))).toBe(false);
  });

  it('K2: runSteps is read by the page only when it is a click or a type with text, at most 10, with an item id', () => {
    const read = (message: unknown) => fromBoard({ source: BOARD_SOURCE, message });
    expect(read({ type: 'runSteps', itemId: 'UI-1', steps })).not.toBeNull();
    expect(read({ type: 'runSteps', itemId: 'UI-1', steps: [{ type: '.a' }] })).toBeNull();
    expect(read({ type: 'runSteps', itemId: 'UI-1', steps: [{ click: '.a', type: '.b', text: 'x' }] })).toBeNull();
    expect(read({ type: 'runSteps', itemId: 'UI-1', steps: [{ click: 1 }] })).toBeNull();
    expect(read({ type: 'runSteps', steps })).toBeNull();
    expect(read({ type: 'runSteps', itemId: 'UI-1', steps: Array.from({ length: 11 }, () => ({ click: '.a' })) })).toBeNull();
  });

  it('K3: withSteps puts the steps of an item before its first applyOps, once per page load, and leaves other messages and items alone', () => {
    const round = roundOf([withStepsItem, item('UI-2')]);
    const done = new Set<string>();
    const first = withSteps(round, [{ type: 'clear' }, apply('UI-1'), apply('UI-2')], done);
    expect(first.map((message) => message.type)).toEqual(['clear', 'runSteps', 'applyOps', 'applyOps']);
    expect(first[1]).toEqual({ type: 'runSteps', itemId: 'UI-1', steps });
    expect(withSteps(round, [apply('UI-1')], done).map((message) => message.type)).toEqual(['applyOps']);
    done.clear();
    expect(withSteps(round, [{ type: 'clearOps', itemId: 'UI-1' }, apply('UI-1')], done).map((message) => message.type)).toEqual(['clearOps', 'runSteps', 'applyOps']);
  });

  it('K4: the selectors of the steps are probed once each and reported with kind step when they find nothing', () => {
    expect(selectorsToProbe([withStepsItem])).toEqual(['.list', 'input[type=text]', 'aside button:nth-of-type(2)', '.row']);
    const report = probeReport([withStepsItem], { '.list': 1, 'input[type=text]': 1, 'aside button:nth-of-type(2)': 0, '.row': 2 });
    expect(report.unmatched).toEqual([{ item: 'UI-1', selector: 'aside button:nth-of-type(2)', kind: 'step' }]);
  });
});
