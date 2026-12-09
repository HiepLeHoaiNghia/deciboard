import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { renderHtml } from '../export/html';
import { buildRecord } from '../export/record';
import { RoundRefused } from '../host/round-file';

import { runGh } from './gh';
import { type Io, refused, type Result } from './io';
import { runShareAnswerable } from './run-share-answerable';
import { sourceOf } from './run-export';
import type { ShareParsed } from './share-args';

const FILE = 'decision-record.html';
const WARNING = 'Anyone who has the link can read it, and the notes in the file may be sensitive: read the file before you publish it.';

export async function runShare(args: Extract<ShareParsed, { kind: 'share' }>, io: Io): Promise<Result> {
  if (args.answerable) return runShareAnswerable(args, io);
  try {
    const source = await sourceOf(args, io);
    if (typeof source === 'string') {
      io.err(`${source}\n`);
      return { code: 1 };
    }
    const html = renderHtml(buildRecord({ ...source, section: args.section }));

    if (!args.gist) {
      const path = args.output ?? FILE;
      await writeFile(path, html);
      io.out(`Wrote ${path}\nIt is a read-only snapshot: a copy of the decisions as they are now, with no script and nothing that can change them. Send the file as it is.\n`);
      return { code: 0 };
    }

    // Nothing is published, and gh is not even asked, until there is a way to say yes.
    if (!args.yes && !io.confirm) {
      io.err(`share --gist asks before it publishes, and there is no terminal to ask: add --yes to publish the snapshot as a secret gist.\n`);
      return { code: 2 };
    }
    const gh = io.gh ?? runGh;
    const who = await gh(['api', 'user', '--jq', '.login']);
    if (who.code !== 0 || who.stdout.trim() === '') {
      io.err(`gh is not logged in to GitHub (${who.stderr.trim() || 'no account'}): run \`gh auth login\`, or send the file instead.\n`);
      return { code: 1 };
    }
    const account = who.stdout.trim();
    const question = `Publish ${FILE} as a SECRET gist on github.com for the account "${account}"?\n${WARNING}\n`;
    if (!args.yes && !(await (io.confirm as NonNullable<Io['confirm']>)(question))) {
      io.out('Nothing published.\n');
      return { code: 0 };
    }

    const folder = await mkdtemp(join(tmpdir(), 'deciboard-share-'));
    try {
      const file = join(folder, FILE);
      await writeFile(file, html);
      // No --public: a gist is secret unless that is asked for.
      const made = await gh(['gist', 'create', file, '--desc', `Deciboard decision record: ${source.round.title}`]);
      if (made.code !== 0) {
        io.err(`gh could not create the gist: ${made.stderr.trim() || 'no reason given'}\n`);
        return { code: 1 };
      }
      io.out(`Published as a secret gist for ${account}: ${made.stdout.trim()}\n${WARNING}\n`);
      return { code: 0 };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  } catch (error) {
    if (error instanceof RoundRefused) return refused(io, error);
    const message = error instanceof Error ? error.message : String(error);
    io.err(`${/\bgh\b|ENOENT/.test(message) ? `gh could not be run (${message}): install the GitHub CLI and run \`gh auth login\`, or send the file instead.` : message}\n`);
    return { code: 1 };
  }
}
