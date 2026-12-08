// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { z } from 'zod';

import { labelOf, problemsOf } from '../core/answers';
import { type Feedback, sanitizeFeedback, sanitizeRevised } from '../core/feedback';
import type { Answers, Round } from '../core/round-types';
import { loadAnswers } from '../core/storage';
import type { Changed, Fingerprint, Lifecycle, TrailEntry } from '../core/trail';

export { changedOfFile, fingerprintsOfFile, lifecycleOfFile, trailOfFile } from './trail-file';

/**
 * `<round>.answers.json`. `status: "answered"` is the signal the asker reads: every item has an answer, none conflicts or lacks a
 * required note, and the person pressed Submit (`submitted`). Until then it is `in-progress` and `problems` says why; all items chosen
 * but not submitted is a draft. The answers are kept even while they conflict, so a reload brings them back. A file written before
 * Submit existed has no `submitted`: it counts as submitted.
 */
export type AnswersFile = {
  round: string;
  status: 'answered' | 'in-progress' | 'revision-requested';
  /** The person pressed Submit and has not changed an answer since; `false` while the round is a draft. Absent in a file written before Submit existed (read as submitted). */
  submitted?: boolean;
  updatedAt: string | null;
  answers: { round: string; item: string; answer: string; label: string; note: string; timestamp: string }[];
  unanswered: string[];
  problems: string[];
  /** Requests to revise an item; absent when there are none. While there is one the status is `revision-requested`, whatever the answers say. */
  feedback?: Feedback[];
  /** `open` until the round is answered once, `answered`, `reopened` when it was answered and no longer is. */
  lifecycle: Lifecycle;
  /** Every answer that was changed or taken away, in order; absent when none was. */
  history?: TrailEntry[];
  /** Items that changed since they were answered (the round was presented again): the person looks at them again. While there is one the status is `in-progress`. */
  changed?: Changed[];
  /** What each answered item looked like (a hash of its question, options and diagram) when it was answered; the host compares it with the round when it is presented again. */
  fingerprints?: Record<string, Fingerprint>;
  /** Items whose request was acted on: the agent presented them again changed. Absent when there are none. */
  revised?: string[];
};

/** Only what the round knows: its items, and for each one of its options (or "no preference"). Notes and times are kept. */
export function sanitizeAnswers(round: Round, answers: unknown): Answers {
  return loadAnswers(round, { getItem: () => JSON.stringify(answers) }, '');
}

/**
 * Whether the person may press the final button. With a change request standing, yes at once: the request is what goes to the agent, so the
 * other items need no answer yet (the agent revises, shows the round again, and the rest is decided then). Without one: every item has an
 * answer, nothing conflicts or lacks a required note, and no item waits to be looked at again.
 */
export function readyToSubmit(round: Round, answers: Answers, extras: { feedback?: Feedback[]; changed?: Changed[] } = {}): boolean {
  if ((extras.feedback?.length ?? 0) > 0) return true;
  return !round.items.some((item) => !answers[item.id]) && problemsOf(round, answers).length === 0 && (extras.changed?.length ?? 0) === 0;
}

export function answersFileOf(
  round: Round,
  answers: Answers,
  updatedAt: string | null,
  extras: { feedback?: Feedback[]; revised?: string[]; lifecycle?: Lifecycle; history?: TrailEntry[]; changed?: Changed[]; fingerprints?: Record<string, Fingerprint>; submitted?: boolean } = {}
): AnswersFile {
  const given = round.items.filter((item) => answers[item.id]);
  const unanswered = round.items.filter((item) => !answers[item.id]).map((item) => item.id);
  const problems = problemsOf(round, answers).map((problem) => problem.message);
  const submitted = extras.submitted ?? true;
  const hasRequests = (extras.feedback?.length ?? 0) > 0;
  const status: AnswersFile['status'] = hasRequests
    ? submitted
      ? 'revision-requested'
      : 'in-progress'
    : unanswered.length === 0 && problems.length === 0 && (extras.changed?.length ?? 0) === 0 && submitted
      ? 'answered'
      : 'in-progress';
  return {
    round: round.id,
    status,
    submitted,
    lifecycle: extras.lifecycle ?? (status === 'answered' ? 'answered' : 'open'),
    updatedAt,
    answers: given.map(({ id }) => ({
      round: round.id,
      item: id,
      answer: answers[id].answer,
      label: labelOf(round, id, answers[id].answer),
      note: answers[id].note,
      timestamp: answers[id].timestamp
    })),
    unanswered,
    problems,
    ...((extras.feedback?.length ?? 0) > 0 ? { feedback: extras.feedback } : {}),
    ...((extras.revised?.length ?? 0) > 0 ? { revised: extras.revised } : {}),
    ...((extras.history?.length ?? 0) > 0 ? { history: extras.history } : {}),
    ...((extras.changed?.length ?? 0) > 0 ? { changed: extras.changed } : {}),
    ...(Object.keys(extras.fingerprints ?? {}).length > 0 ? { fingerprints: extras.fingerprints } : {})
  };
}

const extrasSchema = z.object({ round: z.string(), feedback: z.unknown().optional(), revised: z.unknown().optional() });

/** The requests to revise an item that a file holds for this round (nothing for another round's file, or text that is no answers file). */
export function feedbackOfFile(round: Round, file: unknown): Feedback[] {
  const parsed = extrasSchema.safeParse(file);
  return parsed.success && parsed.data.round === round.id ? sanitizeFeedback(round, parsed.data.feedback) : [];
}

/** The items a file says were revised, for this round. */
export function revisedOfFile(round: Round, file: unknown): string[] {
  const parsed = extrasSchema.safeParse(file);
  return parsed.success && parsed.data.round === round.id ? sanitizeRevised(round, parsed.data.revised) : [];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The answers of a file the host wrote or `review.json` (another round's file, or text that is no answers file, gives nothing). */
export function answersOfFile(round: Round, file: unknown): Answers {
  if (!isRecord(file) || file['round'] !== round.id || !Array.isArray(file['answers'])) {
    return {};
  }
  const byItem: Record<string, unknown> = {};
  for (const entry of file['answers']) {
    if (isRecord(entry) && typeof entry['item'] === 'string' && typeof entry['answer'] === 'string') {
      byItem[entry['item']] = {
        answer: entry['answer'],
        note: typeof entry['note'] === 'string' ? entry['note'] : '',
        timestamp: typeof entry['timestamp'] === 'string' ? entry['timestamp'] : undefined
      };
    }
  }
  return sanitizeAnswers(round, byItem);
}

/** The person's Submit stands in a file the host wrote: it says `answered` only after Submit (a file from before Submit existed counts as submitted). */
export const submittedOfFile = (file: unknown): boolean => isRecord(file) && file['status'] === 'answered';

/**
 * The change requests went to the agent and it has not presented the round again: the file says `revision-requested` and `submitted`. The board
 * is then locked (no choice, no Confirm all) until the agent presents it again, which writes a new file state.
 */
export const sentOfFile = (file: unknown): boolean => isRecord(file) && file['status'] === 'revision-requested' && file['submitted'] !== false;
