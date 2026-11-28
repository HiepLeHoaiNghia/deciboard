import { defaultHistory } from '../history/history';
import { decisionRecord } from '../history/record-text';

import type { HistoryParsed } from './history-args';
import type { Io, Result } from './io';

const DAY_MS = 86_400_000;

export async function runHistory(args: Exclude<HistoryParsed, { kind: 'error' }>, io: Io): Promise<Result> {
  const history = io.history ?? defaultHistory();

  if (args.kind === 'history') {
    const records = history.list({ project: args.project, search: args.search, since: args.since });
    if (records.length === 0) {
      io.out(`No decisions found${history.list().length === 0 ? ` (nothing is kept yet under ${history.dir})` : ''}.\n`);
      return { code: 0 };
    }
    const width = Math.max(...records.map((record) => record.id.length));
    const notes = (record: (typeof records)[number]) => `${record.supersedes ? `  (supersedes ${record.supersedes})` : ''}${record.supersededBy ? `  (superseded by ${record.supersededBy})` : ''}`;
    io.out(`${records.map((record) => `${record.id.padEnd(width)}  ${record.answeredAt.slice(0, 10)}  ${record.revisions} revision${record.revisions === 1 ? '' : 's'}  ${record.title}${notes(record)}`).join('\n')}\n`);
    return { code: 0 };
  }

  if (args.kind === 'history-show') {
    const found = history.show(args.id, args.revision);
    if (!found) {
      const known = history.show(args.id);
      io.err(known && args.revision !== undefined ? `${args.id} has no revision ${args.revision} (it has ${known.record.revisions}).\n` : `No record "${args.id}". \`deciboard history\` lists the ids.\n`);
      return { code: 1 };
    }
    io.out(decisionRecord(found));
    return { code: 0 };
  }

  const now = (io.now ?? Date.now)();
  const old = history.olderThan(args.olderThanMs, now);
  const days = Math.round(args.olderThanMs / DAY_MS);
  if (old.length === 0) {
    io.out(`Nothing older than ${days} days.\n`);
    return { code: 0 };
  }
  const list = old.map((record) => `  ${record.id}  ${record.answeredAt.slice(0, 10)}  ${record.title}`).join('\n');
  if (!args.yes) {
    if (!io.confirm) {
      io.err(`purge asks before it deletes, and there is no terminal to ask: add --yes to delete these ${old.length} record${old.length === 1 ? '' : 's'}.\n${list}\n`);
      return { code: 2 };
    }
    if (!(await io.confirm(`Delete ${old.length} record${old.length === 1 ? '' : 's'} older than ${days} days?\n${list}\n`))) {
      io.out('Nothing deleted.\n');
      return { code: 0 };
    }
  }
  const removed = history.remove(old.map((record) => record.id));
  io.out(`Deleted ${removed.length} record${removed.length === 1 ? '' : 's'}:\n${removed.map((id) => `  ${id}`).join('\n')}\n`);
  return { code: 0 };
}
