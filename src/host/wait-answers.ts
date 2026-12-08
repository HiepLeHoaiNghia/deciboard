// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import type { AnswersFile } from '../board/answers-file';
import { type Feedback, type Intent, withIntents } from '../core/feedback';
import type { Round } from '../core/round-types';

import { readAnswersFile } from './answers-io';

export type WaitOptions = {
  answersPath: string;
  round: Round;
  /** How often the answers file is read (default 600 ms). */
  intervalMs?: number;
  signal?: AbortSignal;
};

/** How a wait ended: the person answered everything, or asked for an item to be revised (the answers so far are kept either way). */
export type Outcome = {
  status: 'answered' | 'revision-requested';
  answers: (AnswersFile['answers'][number] & { intent: Intent })[];
  feedback: Feedback[];
};

/**
 * Resolves once the answers file says `answered` (every item answered, no conflict, no missing note) or `revision-requested` (the person
 * asked for an item to be revised, even when every item is answered); never before. A missing, broken or other round's file reads as
 * "not yet". Rejects when `signal` aborts.
 */
export async function waitForOutcome(options: WaitOptions): Promise<Outcome> {
  const { answersPath, round, intervalMs = 600, signal } = options;
  for (;;) {
    if (signal?.aborted) {
      throw new Error('Waiting for the answers was stopped.');
    }
    const file = await readAnswersFile(answersPath, round);
    if (file.status === 'revision-requested') {
      return { status: 'revision-requested', answers: withIntents(file.answers, file.feedback ?? []), feedback: file.feedback ?? [] };
    }
    if (file.status === 'answered' && file.problems.length === 0) {
      return { status: 'answered', answers: withIntents(file.answers, []), feedback: [] };
    }
    await new Promise<void>((done) => {
      const timer = setTimeout(done, intervalMs);
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          done();
        },
        { once: true }
      );
    });
  }
}
