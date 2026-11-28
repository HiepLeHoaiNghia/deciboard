import { createHash } from 'node:crypto';

import type { Item } from '../core/round-types';
import type { Fingerprint } from '../core/trail';

/** JSON with the keys of every object in order, so that the same item always writes the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, inner]) => inner !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonical(inner)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** 16 hex characters that change when anything about the item changes (its question, a label, a diagram, ...) and not otherwise. */
export function itemHashOf(item: Item): string {
  return createHash('sha256').update(canonical(item)).digest('hex').slice(0, 16);
}

const short = (value: unknown): string => createHash('sha256').update(canonical(value)).digest('hex').slice(0, 16);

/**
 * A hash of each part of an item: its question; its options (value, label, mark and the rest, without their diagrams); and its diagrams
 * (the item's and each option's). Any other text of the item (reason, example, where) is in none of them.
 */
export function partHashesOf(item: Item): Fingerprint {
  return {
    question: short(item.question),
    options: short(item.options.map(({ diagram: _diagram, ...rest }) => rest)),
    diagram: short({ item: item.diagram, options: Object.fromEntries(item.options.filter((option) => option.diagram !== undefined).map((option) => [option.value, option.diagram])) })
  };
}
