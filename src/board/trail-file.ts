import { z } from 'zod';

import type { Round } from '../core/round-types';
import type { Changed, Fingerprint, Lifecycle, TrailEntry } from '../core/trail';
import { PARTS } from '../core/trail';

const entrySchema = z.object({ item: z.string(), from: z.string(), to: z.string().nullable(), at: z.string() });
const changedSchema = z.object({ item: z.string(), parts: z.array(z.string()) });
const printSchema = z.object({ question: z.string(), options: z.string(), diagram: z.string() });
const fileSchema = z.object({
  round: z.string(),
  lifecycle: z.unknown().optional(),
  history: z.array(z.unknown()).optional(),
  changed: z.array(z.unknown()).optional(),
  fingerprints: z.record(z.string(), z.unknown()).optional()
});

const thisRound = (round: Round, file: unknown) => {
  const parsed = fileSchema.safeParse(file);
  return parsed.success && parsed.data.round === round.id ? parsed.data : undefined;
};

/** The changes of answers a file records, for the items of this round, in the order they were made. */
export function trailOfFile(round: Round, file: unknown): TrailEntry[] {
  const ids = new Set(round.items.map((item) => item.id));
  return (thisRound(round, file)?.history ?? []).flatMap((entry) => {
    const parsed = entrySchema.safeParse(entry);
    return parsed.success && ids.has(parsed.data.item) ? [parsed.data] : [];
  });
}

/** The items a file says changed since they were answered, with the parts that changed; unknown parts and items are dropped. */
export function changedOfFile(round: Round, file: unknown): Changed[] {
  const ids = new Set(round.items.map((item) => item.id));
  return (thisRound(round, file)?.changed ?? []).flatMap((entry) => {
    const parsed = changedSchema.safeParse(entry);
    if (!parsed.success || !ids.has(parsed.data.item)) return [];
    const parts = PARTS.filter((part) => parsed.data.parts.includes(part));
    return parts.length > 0 ? [{ item: parsed.data.item, parts }] : [];
  });
}

/** What each answered item looked like when it was answered (a hash for each of its parts). */
export function fingerprintsOfFile(round: Round, file: unknown): Record<string, Fingerprint> {
  const ids = new Set(round.items.map((item) => item.id));
  const found = thisRound(round, file)?.fingerprints ?? {};
  return Object.fromEntries(
    Object.entries(found).flatMap(([item, print]) => {
      const parsed = printSchema.safeParse(print);
      return parsed.success && ids.has(item) ? [[item, parsed.data] as const] : [];
    })
  );
}

/** The life a file says the round is in; `undefined` for a file that does not say, or says something else. */
export function lifecycleOfFile(round: Round, file: unknown): Lifecycle | undefined {
  const life = thisRound(round, file)?.lifecycle;
  return life === 'open' || life === 'answered' || life === 'reopened' ? life : undefined;
}
