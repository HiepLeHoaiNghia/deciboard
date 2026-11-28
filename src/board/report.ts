import type { Round } from '../core/round-types';
import { inState } from '../core/scope';

export type PageReport = {
  /** After applyOps: what each item's operations matched and the selectors that matched nothing. */
  ops: Record<string, { matched: number; missed: string[] }>;
  /** After Show me: how many elements each target found. */
  found: Record<string, number>;
};

export const EMPTY_REPORT: PageReport = { ops: {}, found: {} };

/**
 * The part of a report that is about the state the page shows at `address`: an item of another state has nothing missing here, so
 * the board never warns about a thing that is fine in its own state. Its selectors and its target count only on its state.
 */
export function scopedReport(round: Round, target: string, address: string | null, report: PageReport): PageReport {
  const here = round.items.filter((item) => inState(item, target, address));
  const ids = new Set(here.map((item) => item.id));
  const targets = new Set(here.map((item) => item.target));
  return {
    ops: Object.fromEntries(Object.entries(report.ops).filter(([id]) => ids.has(id))),
    found: Object.fromEntries(Object.entries(report.found).filter(([selector]) => targets.has(selector)))
  };
}
