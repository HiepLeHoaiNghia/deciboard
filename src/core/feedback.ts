// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { z } from 'zod';

import type { Round } from './round-types';

/** What the person means by one decision: it stands, it stands and carries a note the agent must apply, or it must be revised first. */
export type Intent = 'decided' | 'decided-with-note' | 'change-requested';

/** `decisions` with the intent of each: a change request wins over a note, and a note over nothing. */
export function withIntents<T extends { item: string; note: string }>(decisions: readonly T[], feedback: readonly Feedback[]): (T & { intent: Intent })[] {
  const asked = new Set(feedback.map((entry) => entry.item));
  return decisions.map((decision) => ({ ...decision, intent: asked.has(decision.item) ? 'change-requested' : decision.note.trim() ? 'decided-with-note' : 'decided' }));
}

/** The reasons a person can give for asking an agent to revise an item (chips on the card). */
export const REASONS = [
  'Unclear wording',
  'Diagram not understandable',
  'Options do not fit',
  'Missing an option',
  'Needs an example',
  'Other'
] as const;

/**
 * A request to revise one item. The item's answer is kept. `itemHash` is written by the host when the request arrives: it fingerprints the
 * item as the person saw it, so that a later presentation of the round can tell the item was revised.
 */
export type Feedback = {
  item: string;
  kind: 'revision';
  reasons: string[];
  note: string;
  timestamp: string;
  itemHash?: string;
};

const entrySchema = z.object({
  item: z.string(),
  kind: z.literal('revision'),
  reasons: z.array(z.unknown()).default([]),
  note: z.string().default(''),
  timestamp: z.string().default(() => new Date(0).toISOString()),
  itemHash: z.string().optional()
});

const isReason = (value: unknown): value is string => typeof value === 'string' && (REASONS as readonly string[]).includes(value);

/**
 * The well formed requests of `raw`, for the items the round has: a request for an unknown item or of another kind is dropped; reasons are
 * kept once each and only if they are one of {@link REASONS}; one request per item, the latest wins.
 */
export function sanitizeFeedback(round: Round, raw: unknown): Feedback[] {
  const list = z.array(z.unknown()).safeParse(raw);
  if (!list.success) return [];
  const known = new Set(round.items.map((item) => item.id));
  const latest = new Map<string, Feedback>();
  for (const candidate of list.data) {
    const parsed = entrySchema.safeParse(candidate);
    if (!parsed.success || !known.has(parsed.data.item)) continue;
    const { reasons, itemHash, ...rest } = parsed.data;
    latest.set(rest.item, { ...rest, reasons: [...new Set(reasons.filter(isReason))], ...(itemHash === undefined ? {} : { itemHash }) });
  }
  return [...latest.values()];
}

/** The ids of `raw` that are items of the round, once each. */
export function sanitizeRevised(round: Round, raw: unknown): string[] {
  const list = z.array(z.unknown()).safeParse(raw);
  if (!list.success) return [];
  const known = new Set(round.items.map((item) => item.id));
  return [...new Set(list.data.filter((id): id is string => typeof id === 'string' && known.has(id)))];
}
