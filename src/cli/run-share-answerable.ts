// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { needsPage } from '../core/round-live';
import { standaloneHtml } from '../export/standalone-html';
import { loadRound, RoundRefused } from '../host/round-file';

import { type Io, refused, type Result } from './io';

/** `deciboard share round.json --answerable`: one HTML file, the whole board with the round inside, that the other person opens from their disk. */
export async function runShareAnswerable(args: { source: string; output: string | undefined }, io: Io): Promise<Result> {
  if (!existsSync(args.source)) {
    io.err(`No file "${args.source}": --answerable needs the round file itself (a history id has no board to carry).\n`);
    return { code: 1 };
  }
  try {
    const round = await loadRound(args.source);
    const [js, css] = await Promise.all([readFile(join(io.assets.boardDir, 'board.js'), 'utf8'), readFile(join(io.assets.boardDir, 'board.css'), 'utf8')]);
    const path = args.output ?? `${basename(args.source).replace(/\.json$/i, '')}.answerable.html`;
    await writeFile(path, standaloneHtml(round, { js, css }));
    const live = needsPage(round);
    io.out(
      `Wrote ${path}\nIt is the whole board with the round inside: send the file as it is. The other person opens it in a browser (no internet, no account, nothing to install), answers, presses Submit and sends back the file it offers (${round.id}.reply.json).\nThen: deciboard receive ${round.id}.reply.json ${args.source}\n`
    );
    if (live.length > 0) io.err(`Note: ${live.length} item${live.length === 1 ? '' : 's'} (${live.join(', ')}) change or point at a page, and a file has no page to show: the person sees the question and the options only. Use --share for those.\n`);
    return { code: 0 };
  } catch (error) {
    if (error instanceof RoundRefused) return refused(io, error);
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}
