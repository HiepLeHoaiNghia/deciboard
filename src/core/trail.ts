import type { Answers } from './round-types';

/** What an item is made of, for telling what changed when a round is presented again. */
export const PARTS = ['question', 'options', 'diagram'] as const;
export type Part = (typeof PARTS)[number];
/** A short hash of each part of an item, as it was when the person answered. */
export type Fingerprint = Record<Part, string>;
/** An item that changed since it was answered, and in what. */
export type Changed = { item: string; parts: Part[] };

/** One change of an answer: `to` is `null` when the answer was taken away (cleared, or its option is gone). */
export type TrailEntry = { item: string; from: string; to: string | null; at: string };

/** `open` until it is answered once; `answered`; `reopened` when it was answered and no longer is. (`superseded` is told by the history, not by the file.) */
export type Lifecycle = 'open' | 'answered' | 'reopened';

/**
 * The answers that changed between two states: an item that had an answer and now has another, or none. Answering for the first time is
 * not a change, and neither is writing another note. One entry per item, in the order of the old answers.
 */
export function trailEntries(before: Answers, after: Answers, at: string): TrailEntry[] {
  return Object.entries(before).flatMap(([item, was]) => {
    const now = after[item]?.answer ?? null;
    return now === was.answer ? [] : [{ item, from: was.answer, to: now, at }];
  });
}

/** The life of the round after a save, from its life before and the status the save gave it. */
export function lifecycleOf(previous: Lifecycle | undefined, status: 'answered' | 'in-progress' | 'revision-requested'): Lifecycle {
  if (status === 'answered') return 'answered';
  return previous === 'answered' || previous === 'reopened' ? 'reopened' : 'open';
}
