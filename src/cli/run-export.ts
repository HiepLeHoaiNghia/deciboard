import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';

import { answersOfFile } from '../board/answers-file';
import { renderHtml } from '../export/html';
import { renderMarkdown } from '../export/markdown';
import { buildRecord, type RecordStatus } from '../export/record';
import type { Answers, Round } from '../core/round-types';
import { answersPathOf, readAnswersFile } from '../host/answers-io';
import { loadRound, RoundRefused } from '../host/round-file';
import { defaultHistory } from '../history/history';

import type { ExportParsed } from './export-args';
import { type Io, refused, type Result } from './io';

const HISTORY_ID = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

export type Source = { round: Round; answers: Answers; status: RecordStatus };

/** The round and what was answered: from a round file and its answers file, or from a record of the history. A text is why there is none. */
export async function sourceOf(args: { source: string; revision?: number }, io: Io): Promise<Source | string> {
  if (existsSync(args.source) || !HISTORY_ID.test(args.source)) {
    const round = await loadRound(args.source);
    const file = await readAnswersFile(answersPathOf(args.source), round);
    return { round, answers: answersOfFile(round, file), status: file.status };
  }
  const history = io.history ?? defaultHistory();
  const found = history.show(args.source, args.revision);
  if (!found) {
    const known = history.show(args.source);
    return known && args.revision !== undefined ? `${args.source} has no revision ${args.revision} (it has ${known.record.revisions}).` : `No file or record "${args.source}". \`deciboard history\` lists the ids.`;
  }
  return { round: found.round, answers: answersOfFile(found.round, found.answers), status: found.answers.status };
}

export async function runExport(args: Extract<ExportParsed, { kind: 'export' }>, io: Io): Promise<Result> {
  try {
    const source = await sourceOf(args, io);
    if (typeof source === 'string') {
      io.err(`${source}\n`);
      return { code: 1 };
    }
    const record = buildRecord({ ...source, section: args.section });
    const text = args.format === 'md' ? renderMarkdown(record) : renderHtml(record);
    if (args.output) {
      await writeFile(args.output, text);
      io.out(`Wrote ${args.output}\n`);
    } else {
      io.out(text);
    }
    return { code: 0 };
  } catch (error) {
    if (error instanceof RoundRefused) return refused(io, error);
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}
