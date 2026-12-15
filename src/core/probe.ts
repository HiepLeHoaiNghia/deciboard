import type { Item, PageStep } from './round-types';

/** The selector a step acts on. */
const stepSelector = (step: PageStep): string => ('click' in step ? step.click : step.type);

/** A selector of the round that matched nothing on the page: the `target` of an item, the selector of an operation of one option, or a step of the item. */
export type Unmatched = { item: string; selector: string; kind: 'target' | 'op' | 'step'; option?: string }; // plan-exempt — a small part of issue 15. living-docs-exempt — docs/item-steps.md

/**
 * An `insert` whose selector matched more than one element on the page: every match got its own copy, so the person sees `matched` copies
 * where the agent may have meant one.
 */
export type Multiple = { item: string; option: string; selector: string; matched: number };

/** What the page said about every selector of the round: how many were looked for, the ones that found no element, and the inserts that found many. */
export type ProbeReport = { checked: number; unmatched: Unmatched[]; multiple: Multiple[] }; // plan-exempt — a small part of issue 15. living-docs-exempt — README and skill

/** Every selector the items rely on, each once: the `target` of an item (not `none`) and the selector of every operation of every option. */
export function selectorsToProbe(items: readonly Item[]): string[] {
  const selectors = items.flatMap((item) => [
    ...(item.target && item.target !== 'none' ? [item.target] : []),
    ...(item.steps ?? []).map(stepSelector),
    ...item.options.flatMap((option) => (option.ops ?? []).map((op) => op.selector))
  ]);
  return [...new Set(selectors)];
}

/**
 * Which of those selectors found nothing, from the counts the page sent back (`found`). A selector the page was not asked about is not
 * reported; a selector the browser rejects counts as found nothing. Each one names its item, and its option for an operation.
 */
export function probeReport(items: readonly Item[], found: Readonly<Record<string, number>>): ProbeReport {
  const empty = (selector: string) => found[selector] === 0;
  const unmatched = items.flatMap((item): Unmatched[] => [
    ...(item.target && item.target !== 'none' && empty(item.target) ? [{ item: item.id, selector: item.target, kind: 'target' as const }] : []),
    ...[...new Set((item.steps ?? []).map(stepSelector))].filter(empty).map((selector) => ({ item: item.id, selector, kind: 'step' as const })),
    ...item.options.flatMap((option) =>
      [...new Set((option.ops ?? []).map((op) => op.selector))]
        .filter(empty)
        .map((selector) => ({ item: item.id, option: option.value, selector, kind: 'op' as const }))
    )
  ]);
  const multiple = items.flatMap((item): Multiple[] =>
    item.options.flatMap((option) =>
      [...new Set((option.ops ?? []).filter((op) => op.op === 'insert').map((op) => op.selector))]
        .filter((selector) => (found[selector] ?? 0) > 1)
        .map((selector) => ({ item: item.id, option: option.value, selector, matched: found[selector] }))
    )
  );
  return { checked: selectorsToProbe(items).length, unmatched, multiple };
}
