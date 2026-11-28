import { splitFlag } from './arg-util';

export type HistoryParsed =
  | { kind: 'history'; project: string | undefined; search: string | undefined; since: string | undefined }
  | { kind: 'history-show'; id: string; revision: number | undefined }
  | { kind: 'history-purge'; olderThanMs: number; yes: boolean }
  | { kind: 'error'; message: string };

const USAGE = [
  'Usage: deciboard history [--project X] [--search TEXT] [--since YYYY-MM-DD]',
  '       deciboard history show <id> [--revision N]',
  '       deciboard history purge --older-than 90d [--yes]'
].join('\n');
const fail = (message: string): HistoryParsed => ({ kind: 'error', message: `${message}\n${USAGE}` });

const DAY_MS = 86_400_000;
const isDate = (text: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
};

/** The value of `--name value` or `--name=value`; `undefined` when it is missing. */
function valueOf(args: string[], at: number, inline: string | undefined): [string | undefined, number] {
  return inline !== undefined ? [inline, at] : [args[at + 1], at + 1];
}

function parseList(args: string[]): HistoryParsed {
  let project: string | undefined;
  let search: string | undefined;
  let since: string | undefined;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (flag !== '--project' && flag !== '--search' && flag !== '--since') {
      return fail(flag.startsWith('-') ? `Unknown option ${flag}.` : `history takes no argument, not "${flag}".`);
    }
    const [value, next] = valueOf(args, at, inline);
    if (value === undefined || value.startsWith('--')) return fail(`${flag} needs a value.`);
    at = next;
    if (flag === '--project') project = value;
    else if (flag === '--search') search = value;
    else if (!isDate(value)) return fail(`--since needs a date like 2026-11-01, not "${value}".`);
    else since = value;
  }
  return { kind: 'history', project, search, since };
}

function parseShow(args: string[]): HistoryParsed {
  const ids: string[] = [];
  let revision: number | undefined;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (flag === '--revision') {
      const [value, next] = valueOf(args, at, inline);
      at = next;
      if (!/^[1-9]\d*$/.test(value ?? '')) return fail(`--revision needs a whole number from 1, not "${value ?? ''}".`);
      revision = Number(value);
    } else if (flag.startsWith('-')) {
      return fail(`Unknown option ${flag}.`);
    } else {
      ids.push(flag);
    }
  }
  if (ids.length === 0) return fail('Name the record to show (the id that `deciboard history` prints).');
  if (ids.length > 1) return fail(`Unexpected extra argument "${ids[1]}": one id only.`);
  return { kind: 'history-show', id: ids[0], revision };
}

function parsePurge(args: string[]): HistoryParsed {
  let days: number | undefined;
  let yes = false;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (flag === '--older-than') {
      const [value, next] = valueOf(args, at, inline);
      at = next;
      const match = /^([1-9]\d*)d$/.exec(value ?? '');
      if (!match) return fail(`purge --older-than needs a number of days such as 90d, not "${value ?? ''}".`);
      days = Number(match[1]);
    } else if (flag === '--yes') {
      yes = true;
    } else {
      return fail(flag.startsWith('-') ? `Unknown option ${flag}.` : `purge takes no argument, not "${flag}".`);
    }
  }
  if (days === undefined) return fail('purge --older-than 90d is required: nothing is deleted without an age.');
  return { kind: 'history-purge', olderThanMs: days * DAY_MS, yes };
}

export function parseHistory(args: string[]): HistoryParsed {
  const [first, ...rest] = args;
  if (first === 'show') return parseShow(rest);
  if (first === 'purge') return parsePurge(rest);
  return parseList(args);
}
