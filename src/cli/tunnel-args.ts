// plan: projects/deciboard/plans/tunnel-setup (P3). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { splitFlag } from './arg-util';

export type TunnelParsed =
  | { kind: 'tunnel'; action: 'setup'; hostname: string | undefined; name: string | undefined; port: number | undefined; login: boolean; json: boolean }
  | { kind: 'tunnel'; action: 'status' | 'start' | 'stop' | 'run'; json: boolean }
  | { kind: 'error'; message: string };

const USAGE = [
  'Usage: deciboard tunnel setup [--hostname <address>] [--name <tunnel>] [--port N] [--login] [--json]',
  '       deciboard tunnel status [--json]',
  '       deciboard tunnel start | stop | run'
].join('\n');
const fail = (message: string): TunnelParsed => ({ kind: 'error', message: `${message}\n${USAGE}` });
const ACTIONS = ['setup', 'status', 'start', 'stop', 'run'] as const;

export function parseTunnel(args: string[]): TunnelParsed {
  const [action, ...rest] = args;
  if (!action || !(ACTIONS as readonly string[]).includes(action)) return fail(action ? `"${action}" is not a tunnel command.` : 'Name what to do with the tunnel.');
  const given: Record<string, string> = {};
  let login = false;
  let json = false;
  for (let at = 0; at < rest.length; at += 1) {
    const [flag, inline] = splitFlag(rest[at]);
    if (['--hostname', '--name', '--port'].includes(flag)) {
      const value = inline ?? rest[++at];
      if (value === undefined || value.startsWith('-')) return fail(`${flag} needs a value.`);
      given[flag] = value;
    } else if (flag === '--login') login = true;
    else if (flag === '--json') json = true;
    else return fail(flag.startsWith('-') ? `Unknown option ${flag}.` : `Unexpected argument "${flag}".`);
  }
  if (action !== 'setup') {
    const extra = Object.keys(given)[0] ?? (login ? '--login' : undefined);
    if (extra) return fail(`${extra} belongs to "tunnel setup".`);
    return { kind: 'tunnel', action: action as 'status' | 'start' | 'stop' | 'run', json };
  }
  const port = given['--port'] === undefined ? undefined : Number(given['--port']);
  if (port !== undefined && !(Number.isInteger(port) && port >= 1 && port <= 65535)) return fail(`--port needs a number from 1 to 65535, not "${given['--port']}".`);
  if (given['--name'] !== undefined && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/.test(given['--name'])) return fail(`--name is letters, digits, - and _, not "${given['--name']}".`);
  return { kind: 'tunnel', action: 'setup', hostname: given['--hostname'], name: given['--name'], port, login, json };
}
