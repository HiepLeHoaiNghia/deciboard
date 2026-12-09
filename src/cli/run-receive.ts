// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { readFile } from 'node:fs/promises';

import { z } from 'zod';

import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { keepDecision } from '../host/history-hook';
import { fileForSave } from '../host/revisions';
import { loadRound, RoundRefused } from '../host/round-file';
import { bodySchema } from '../host/save-body';

import { type Io, refused, type Result } from './io';
import type { ReceiveParsed } from './receive-args';

const replySchema = z.object({ deciboard: z.literal('reply'), version: z.literal(1), round: z.string(), savedAt: z.string(), body: bodySchema });

/**
 * `deciboard receive reply.json round.json`: what the other person sent back becomes the answers file of the round, by the same rules as an
 * answer given on a board of this machine (a round that is not complete stays in progress; the file says so). Nothing is read from anywhere else.
 */
export async function runReceive(args: Extract<ReceiveParsed, { kind: 'receive' }>, io: Io): Promise<Result> {
  try {
    const round = await loadRound(args.round);
    let reply: z.infer<typeof replySchema>;
    try {
      reply = replySchema.parse(JSON.parse(await readFile(args.reply, 'utf8')));
    } catch {
      io.err(`${args.reply} is not a reply made by a Deciboard page (\`deciboard share ${args.round} --answerable\`).\n`);
      return { code: 1 };
    }
    if (reply.round !== round.id) {
      io.err(`${args.reply} answers the round "${reply.round}", not "${round.id}" (${args.round}).\n`);
      return { code: 1 };
    }
    const path = answersPathOf(args.round);
    const at = (io.now ?? Date.now)();
    const file = await fileForSave(round, path, reply.body, new Date(at).toISOString());
    await writeAnswersFile(path, file);
    keepDecision(io.history, round, args.round, file, new Date(at).toISOString());
    const answered = file.answers.length;
    io.out(`Wrote ${path}: ${answered} of ${round.items.length} item${round.items.length === 1 ? '' : 's'} answered, status ${file.status}.\n`);
    if (file.status === 'answered' || file.status === 'revision-requested') io.out(`Read the decisions with: deciboard ask ${args.round} --reuse\n`);
    else io.out(`The round is not complete: ${file.unanswered.length} item${file.unanswered.length === 1 ? '' : 's'} still to answer. Ask for the rest, or open it with: deciboard open ${args.round}\n`);
    return { code: 0 };
  } catch (error) {
    if (error instanceof RoundRefused) return refused(io, error);
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}
