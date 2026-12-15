import { existsSync, renameSync } from 'node:fs';

import type { AnswersFile } from '../board/answers-file';
import type { Round } from '../core/round-types';

import { answersPathOf, readAnswersFile } from './answers-io';
import { applyChanges } from './changes';
import { applyRevisions } from './revisions';

/** `<base>.answers.json` becomes `<base>.answers.<UTC stamp>.json`, with `-2`, `-3` ... when that name is taken. The old file is renamed, never deleted. */
export function archiveAnswers(answersPath: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const stem = `${answersPath.replace(/\.json$/i, '')}.${stamp}`;
  let target = `${stem}.json`;
  for (let n = 2; existsSync(target); n += 1) {
    target = `${stem}-${n}.json`;
  }
  renameSync(answersPath, target);
  return target;
}

export interface GuardOptions {
  /** The caller wants the old decisions, on purpose. */
  reuse?: boolean;
  /** The caller wants to ask again: the old file is kept under a new name. */
  fresh?: boolean;
}

/** Where an old answer stands against the round as it is now: `kept` (nothing changed) or `changed` (the question, options or diagram changed since it was given; `parts` says which). A new item, or an item whose chosen option is gone, makes the round not answered, so `reuse` does not apply and the board opens instead. plan-exempt — a small part of issue 15 */
export type AnswerState = { item: string; state: 'kept' | 'changed'; parts?: string[] };

export type GuardResult =
  | { action: 'proceed'; keptAs?: string }
  | { action: 'reuse'; answers: AnswersFile['answers']; states: AnswerState[] }
  | { action: 'refuse'; answersPath: string }
  | { action: 'pending-revision'; answersPath: string; items: string[] }
  | { action: 'invalid'; message: string };

/**
 * What to do before a board is built for a round: when its answers file already says "answered" (every item answered, no problem), the
 * old decisions must not pass as the answer to a new question. Refuse, unless the caller says `reuse` (take the old ones) or `fresh`
 * (keep the old file, ask again). A missing file, an unfinished one, another round's file or one that is not JSON counts as "not answered".
 */
export async function guardAnswered(roundPath: string, round: Round, options: GuardOptions): Promise<GuardResult> {
  if (options.reuse && options.fresh) {
    return { action: 'invalid', message: 'reuse and fresh cannot be used together: reuse returns the old decisions, fresh asks again.' };
  }
  const answersPath = answersPathOf(roundPath);
  const existing = await readAnswersFile(answersPath, round);
  const unrevised = applyRevisions(round, existing).file.feedback ?? [];
  if (unrevised.length > 0 && !options.fresh) {
    return { action: 'pending-revision', answersPath, items: unrevised.map((entry) => entry.item) };
  }
  if (unrevised.length > 0) return { action: 'proceed', keptAs: archiveAnswers(answersPath) };
  if (existing.status !== 'answered' || existing.problems.length > 0) {
    return { action: 'proceed' };
  }
  // The round changed under answers that were given: it is a reopening (the changed items are marked when the board starts), not a repeat.
  if (!options.reuse && applyChanges(round, existing, existing.updatedAt ?? '').changed) {
    return options.fresh ? { action: 'proceed', keptAs: archiveAnswers(answersPath) } : { action: 'proceed' };
  }
  if (options.reuse) return { action: 'reuse', answers: existing.answers, states: answerStatesOf(round, existing) };
  if (options.fresh) return { action: 'proceed', keptAs: archiveAnswers(answersPath) };
  return { action: 'refuse', answersPath };
}

/** The state of the answer of every item of the round, from the answers file and the round as it is now (the file holds the hash of each item when it was answered). living-docs-exempt — docs/stale-answers.md */
export function answerStatesOf(round: Round, file: AnswersFile): AnswerState[] {
  const marks = new Map((applyChanges(round, file, file.updatedAt ?? '').file.changed ?? []).map((mark) => [mark.item, mark.parts]));
  return round.items.map((item): AnswerState => {
    const parts = marks.get(item.id);
    return parts ? { item: item.id, state: 'changed', parts } : { item: item.id, state: 'kept' };
  });
}

/** The sentence for an agent that took old answers with `reuse` when some of them changed since they were given; `null` when every answer is kept. */
export function statesWarning(states: AnswerState[]): string | null {
  const changed = states.filter((entry) => entry.state === 'changed');
  if (changed.length === 0) return null;
  const what = changed.map((entry) => `${entry.item} (${(entry.parts ?? []).join(', ')})`);
  return `${changed.length} of ${states.length} answers were given before the item changed: ${what.join('; ')}. The person has not seen the change. Run again without reuse to put the round on the board, where the changed items are marked and the person keeps or changes them.`;
}

/** The text for an agent whose round still has a request to revise an item that nothing in the round answers (the item is unchanged). */
export function pendingRevisionText(answersPath: string, items: string[]): string {
  return [
    `This round has a request from the person to revise ${items.length === 1 ? 'item' : 'items'} ${items.join(', ')} (${answersPath}), and ${items.length === 1 ? 'it has' : 'they have'} not been changed.`,
    'Revise only that item in the round file (keep every other item and every item id), then present the round again.',
    'Presenting it unchanged would only return the same request.'
  ].join('\n');
}

/**
 * The text of a refusal for an agent. The person never sees the flags, so it tells the agent to ask them first, in plain words, and
 * only then set `reuse` or `fresh` (`surface` picks the spelling: a tool argument, or a command-line flag).
 */
export function refusalText(surface: 'mcp' | 'open', answersPath: string): string {
  const keep = surface === 'mcp' ? 'reuse: true' : '--reuse';
  const again = surface === 'mcp' ? 'fresh: true' : '--fresh';
  return [
    `This round already has answers (${answersPath}); returning them as if they were new would be wrong.`,
    'Ask the person first, in one short sentence in the chat: keep the old answers, or ask again?',
    `- Keep the old answers (they are still right): call again with ${keep}.`,
    `- Ask again (the requirement changed): call again with ${again}. The old file is kept under a new name, not deleted.`,
    'If unsure, ask the person.'
  ].join('\n');
}
