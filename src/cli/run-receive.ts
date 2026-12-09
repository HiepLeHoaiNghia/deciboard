// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { readFile } from 'node:fs/promises';

import { answersPathOf } from '../host/answers-io';
import { applyReply } from '../host/reply';
import { loadRound, RoundRefused } from '../host/round-file';

import { type Io, refused, type Result } from './io';
import type { ReceiveParsed } from './receive-args';

/**
 * `deciboard receive reply.json round.json`: what the other person sent back becomes the answers file of the round, by the same rules as an
 * answer given on a board of this machine (the board has a button for the same: "Load the reply"). Nothing is read from anywhere else.
 */
export async function runReceive(args: Extract<ReceiveParsed, { kind: 'receive' }>, io: Io): Promise<Result> {
  try {
    const round = await loadRound(args.round);
    const path = answersPathOf(args.round);
    const at = new Date((io.now ?? Date.now)()).toISOString();
    const applied = await applyReply(round, args.round, path, await readFile(args.reply, 'utf8'), at, io.history);
    if (applied.kind === 'not-a-reply') {
      io.err(`${args.reply} is not a reply made by a Deciboard page (\`deciboard share ${args.round} --answerable\`).\n`);
      return { code: 1 };
    }
    if (applied.kind === 'other-round') {
      io.err(`${args.reply} answers the round "${applied.round}", not "${round.id}" (${args.round}).\n`);
      return { code: 1 };
    }
    const { file } = applied;
    io.out(`Wrote ${path}: ${file.answers.length} of ${round.items.length} item${round.items.length === 1 ? '' : 's'} answered, status ${file.status}.\n`);
    if (file.status === 'answered' || file.status === 'revision-requested') io.out(`Read the decisions with: deciboard ask ${args.round} --reuse\n`);
    else io.out(`The round is not complete: ${file.unanswered.length} item${file.unanswered.length === 1 ? '' : 's'} still to answer. Ask for the rest, or open it with: deciboard open ${args.round}\n`);
    return { code: 0 };
  } catch (error) {
    if (error instanceof RoundRefused) return refused(io, error);
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}
