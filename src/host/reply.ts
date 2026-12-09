// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { z } from 'zod';

import type { AnswersFile } from '../board/answers-file';
import type { Round } from '../core/round-types';
import type { History } from '../history/history';

import { writeAnswersFile } from './answers-io';
import { keepDecision } from './history-hook';
import { fileForSave } from './revisions';
import { bodySchema } from './save-body';

export const replySchema = z.object({ deciboard: z.literal('reply'), version: z.literal(1), round: z.string(), savedAt: z.string(), body: bodySchema });

export type Applied = { kind: 'applied'; file: AnswersFile } | { kind: 'not-a-reply' } | { kind: 'other-round'; round: string };

/**
 * What the other person sent back from an answerable file becomes the answers file of the round, by the same rules as an answer given on a
 * board of this machine (a round that is not complete stays in progress; the file says so). Used by `deciboard receive` and by the board's own button.
 */
export async function applyReply(round: Round, roundPath: string, answersPath: string, text: string, now: string, history?: History): Promise<Applied> {
  let reply: z.infer<typeof replySchema>;
  try {
    reply = replySchema.parse(JSON.parse(text));
  } catch {
    return { kind: 'not-a-reply' };
  }
  if (reply.round !== round.id) return { kind: 'other-round', round: reply.round };
  const file = await fileForSave(round, answersPath, reply.body, now);
  await writeAnswersFile(answersPath, file);
  keepDecision(history, round, roundPath, file, now);
  return { kind: 'applied', file };
}
