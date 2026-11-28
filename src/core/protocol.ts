import type { Op } from './round-types';

/** The effects a page reads: `fx` by effect key (`O5` → `longest`), `notes` by effect key for the answers that carry one. */
export type ReviewEffects = { fx: Record<string, string>; notes: Record<string, string> };

/** What is outlined in the preview, and how it is named. `short` is the label when the long one finds no free spot. */
export type Mark = {
  id: string;
  selector: string;
  text: string;
  short: string;
  /** `approve`, `reject` or `change`: how the answer colours the outline. */
  kind: 'approve' | 'reject' | 'change';
};

/** Show me: the target to scroll to and pulse. `nonce` grows with every press, so the same item can be shown again. */
export type ShowMark = { id: string; selector: string; text: string; short: string; nonce?: number };

/** Everything the preview needs, in one message. `ops` holds the tier-1 operations of the chosen option per item (`[]`: undo them). */
export type PreviewState = {
  round: string;
  effects: ReviewEffects;
  show: ShowMark | null;
  marks: Mark[];
  ops?: Record<string, Op[]>;
  /** The accent of the outline (`highlight.color` of the round, or the default accent); a mark that is rejected or has a change requested keeps its own. */
  accent?: string;
};

/** The manager sends the state; the preview asks for it when it has just loaded. */
export const EVENTS = { state: 'gh-review/state', hello: 'gh-review/hello' } as const;
