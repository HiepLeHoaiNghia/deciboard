import { parseDuration, splitFlag } from './arg-util';

export const DEFAULT_HUB_PORT = 4700;

export type AdminParsed =
  | { kind: 'hub'; port: number; open: boolean; notify: boolean }
  | { kind: 'ps' }
  | { kind: 'stop'; id: string | undefined; stale: boolean; olderThanMs: number | undefined }
  | { kind: 'error'; message: string };

const HUB_USAGE = 'Usage: deciboard hub [--port N] [--open] [--notify]';
const STOP_USAGE = 'Usage: deciboard stop <board id>  |  deciboard stop --stale [--older-than 12h]';
const fail = (message: string, usage: string): AdminParsed => ({ kind: 'error', message: `${message}\n${usage}` });

export function parseHub(args: string[]): AdminParsed {
  let port = DEFAULT_HUB_PORT;
  let open = false;
  let notify = false;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (flag === '--port') {
      const text = inline ?? args[++at];
      port = /^\d+$/.test(text ?? '') ? Number(text) : -1;
      if (port < 0 || port > 65535) return fail(`--port needs a whole number from 0 to 65535, not "${text ?? ''}".`, HUB_USAGE);
    } else if (flag === '--open') {
      open = true;
    } else if (flag === '--notify') {
      notify = true;
    } else if (flag.startsWith('-')) {
      return fail(`Unknown option ${flag}.`, HUB_USAGE);
    } else {
      return fail(`hub takes no argument, not "${flag}".`, HUB_USAGE);
    }
  }
  return { kind: 'hub', port, open, notify };
}

export const parsePs = (args: string[]): AdminParsed =>
  args.length === 0 ? { kind: 'ps' } : fail('ps takes no argument.', 'Usage: deciboard ps');

export function parseStop(args: string[]): AdminParsed {
  const ids: string[] = [];
  let stale = false;
  let olderThanMs: number | undefined;
  let olderGiven = false;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (flag === '--stale') {
      stale = true;
    } else if (flag === '--older-than') {
      const text = inline ?? args[++at];
      olderThanMs = parseDuration(text);
      olderGiven = true;
      if (olderThanMs === undefined || olderThanMs === 0) return fail(`--older-than needs a length of time such as 30m or 12h, not "${text ?? ''}".`, STOP_USAGE);
    } else if (flag.startsWith('-')) {
      return fail(`Unknown option ${flag}.`, STOP_USAGE);
    } else {
      ids.push(flag);
    }
  }
  if (olderGiven && !stale) return fail('--older-than only goes with --stale.', STOP_USAGE);
  if (ids.length > 1) return fail(`stop takes one board id, not ${ids.length}.`, STOP_USAGE);
  if (stale && ids.length === 1) return fail('stop takes a board id or --stale, not both.', STOP_USAGE);
  if (!stale && ids.length === 0) return fail('stop needs a board id (see: deciboard ps) or --stale.', STOP_USAGE);
  return { kind: 'stop', id: ids[0], stale, olderThanMs };
}
