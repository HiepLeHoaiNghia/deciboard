// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { takeShareFlags } from './share-tunnel-args';
import type { ShareTunnelSpec } from '../tunnel/share-tunnel';
import { type DoctorParsed, parseDoctor } from './doctor';
import { type AdminParsed, parseHub, parsePs, parseStop } from './admin-args';
import { type ExportParsed, parseExport } from './export-args';
import { type HistoryParsed, parseHistory } from './history-args';
import { parseReceive, type ReceiveParsed } from './receive-args';
import { parseShare, type ShareParsed } from './share-args';
import { parseSetup, type SetupParsed } from './setup-args';
import { parseShoot, type ShootParsed } from './shoot-args'; // plan-exempt — issue 39. living-docs-exempt — docs/page-device.md
import { parseSkill, type SkillParsed } from './skill-args';
import { parseTunnel, type TunnelParsed } from './tunnel-args';
import { type Kind, KINDS } from './starters';
import { parseValidate, type ValidateParsed } from './validate-args';
import { parseDuration, splitFlag } from './arg-util';
import { resolveHostFlags } from './host-flags';
import type { TargetHeaders } from './target-headers';

import { DEFAULT_PORT, USAGE } from './usage';

export { DEFAULT_PORT, USAGE } from './usage';

export type Parsed =
  | { kind: 'open'; round: string; target?: string; targetHeaders?: TargetHeaders; injectCookies?: string[]; publicUrl?: string; publicFrameUrl?: string; share?: ShareTunnelSpec; port: number; inject: boolean; open: boolean; watch: boolean; wait: boolean; reuse: boolean; fresh: boolean }
  | { kind: 'ask'; round: string; target?: string; targetHeaders?: TargetHeaders; injectCookies?: string[]; publicUrl?: string; publicFrameUrl?: string; share?: ShareTunnelSpec; inject: boolean; open: boolean; timeoutMs: number; reuse: boolean; fresh: boolean }
  | Exclude<ValidateParsed, { kind: 'error' }>
  | { kind: 'schema' }
  | { kind: 'example'; starter: Kind }
  | { kind: 'enable'; global: boolean }
  | { kind: 'disable'; global: boolean }
  | Exclude<AdminParsed, { kind: 'error' }>
  | Exclude<HistoryParsed, { kind: 'error' }>
  | Exclude<ExportParsed, { kind: 'error' }>
  | Exclude<ShareParsed, { kind: 'error' }>
  | Exclude<ReceiveParsed, { kind: 'error' }>
  | Exclude<TunnelParsed, { kind: 'error' }>
  | Exclude<SkillParsed, { kind: 'error' }>
  | Exclude<SetupParsed, { kind: 'error' }>
  | Exclude<DoctorParsed, { kind: 'error' }>
  | Exclude<ShootParsed, { kind: 'error' }>
  | { kind: 'help' }
  | { kind: 'version' }
  | { kind: 'error'; message: string };

const OPEN_USAGE =
  'Usage: deciboard open <round.json> [--target <url>] [--port N] [--no-inject] [--public-url <origin> | --share [--share-cmd <command with {port}> [--share-match <regex>]]] [--public-frame-url <origin>] [--open] [--watch] [--wait]';
const fail = (message: string, usage = OPEN_USAGE): Parsed => ({ kind: 'error', message: `${message}\n${usage}` });

type Switches = { inject: boolean; open: boolean; watch: boolean; wait: boolean; reuse: boolean; fresh: boolean };
const SWITCHES: Record<string, Partial<Switches>> = {
  '--no-inject': { inject: false },
  '--open': { open: true },
  '--watch': { watch: true },
  '--wait': { wait: true },
  '--reuse': { reuse: true },
  '--fresh': { fresh: true }
};

const ASK_USAGE =
  'Usage: deciboard ask <round.json> [--target <url>] [--no-inject] [--public-url <origin> | --share [--share-cmd <command with {port}> [--share-match <regex>]]] [--public-frame-url <origin>] [--no-open] [--timeout 30s|5m|2h|0] [--reuse | --fresh]';
/** A board nobody answers must not live for ever: a forgotten one ran for 1 day 14 hours. */
const DEFAULT_ASK_TIMEOUT_MS = 8 * 60 * 60 * 1000;

function parseAsk(argv: string[]): Parsed {
  const taken = takeShareFlags(argv);
  if ('problem' in taken) return fail(taken.problem, ASK_USAGE);
  const args = taken.rest;
  const positional: string[] = [];
  let target: string | undefined;
  let publicUrl: string | undefined;
  let publicFrameUrl: string | undefined;
  let timeoutMs = DEFAULT_ASK_TIMEOUT_MS;
  const flags = { inject: true, open: true, reuse: false, fresh: false };
  const headerFlags: string[] = [];
  const cookieFlags: string[] = [];
  const injectCookieFlags: string[] = [];

  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    const value = () => inline ?? args[++at];

    if (flag === '--target') {
      target = value();
    } else if (flag === '--public-url') {
      publicUrl = value() ?? '';
    } else if (flag === '--public-frame-url') {
      publicFrameUrl = value() ?? '';
    } else if (flag === '--header') {
      headerFlags.push(value() ?? '');
    } else if (flag === '--cookie') {
      cookieFlags.push(value() ?? '');
    } else if (flag === '--inject-cookie') {
      injectCookieFlags.push(value() ?? '');
    } else if (flag === '--timeout') {
      const text = value();
      const ms = parseDuration(text);
      if (ms === undefined) {
        return fail(`--timeout needs a length of time such as 30s, 5m or 2h (0 means no limit), not "${text ?? ''}".`, ASK_USAGE);
      }
      timeoutMs = ms;
    } else if (flag === '--no-inject') {
      flags.inject = false;
    } else if (flag === '--no-open') {
      flags.open = false;
    } else if (flag === '--reuse') {
      flags.reuse = true;
    } else if (flag === '--fresh') {
      flags.fresh = true;
    } else if (flag === '--port') {
      return fail('--port is not an option of ask: it always picks a free port, so parallel agents never collide.', ASK_USAGE);
    } else if (flag.startsWith('-')) {
      return fail(`Unknown option ${flag}.`, ASK_USAGE);
    } else {
      positional.push(flag);
    }
  }

  if (positional.length === 0) return fail('Name the round file to ask about.', ASK_USAGE);
  if (positional.length > 1) return fail(`Unexpected extra argument "${positional[1]}": one round file only.`, ASK_USAGE);
  if (flags.reuse && flags.fresh) {
    return fail('--reuse and --fresh cannot be used together: reuse returns the old decisions, fresh asks again.', ASK_USAGE);
  }
  const checked = resolveHostFlags({ target, publicUrl, publicFrameUrl, headerFlags, cookieFlags, injectCookieFlags, inject: flags.inject });
  if ('problem' in checked) return fail(checked.problem, ASK_USAGE);
  if (taken.share && (publicUrl !== undefined || publicFrameUrl !== undefined)) return fail('--share makes the public address itself: use it, or --public-url for a tunnel you started.', ASK_USAGE);
  return { kind: 'ask', round: positional[0], ...checked.resolved, timeoutMs, ...flags, ...(taken.share ? { share: taken.share } : {}) };
}

function parseOpen(argv: string[]): Parsed {
  const taken = takeShareFlags(argv);
  if ('problem' in taken) return fail(taken.problem);
  const args = taken.rest;
  const positional: string[] = [];
  let target: string | undefined;
  let publicUrl: string | undefined;
  let publicFrameUrl: string | undefined;
  let port = DEFAULT_PORT;
  const switches: Switches = { inject: true, open: false, watch: false, wait: false, reuse: false, fresh: false };
  const headerFlags: string[] = [];
  const cookieFlags: string[] = [];
  const injectCookieFlags: string[] = [];

  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    const value = () => inline ?? args[++at];

    if (flag === '--target') {
      target = value();
    } else if (flag === '--public-url') {
      publicUrl = value() ?? '';
    } else if (flag === '--public-frame-url') {
      publicFrameUrl = value() ?? '';
    } else if (flag === '--header') {
      headerFlags.push(value() ?? '');
    } else if (flag === '--cookie') {
      cookieFlags.push(value() ?? '');
    } else if (flag === '--inject-cookie') {
      injectCookieFlags.push(value() ?? '');
    } else if (flag === '--port') {
      const text = value();
      port = /^\d+$/.test(text ?? '') ? Number(text) : -1;
      if (port < 0 || port > 65535) {
        return fail(`--port needs a whole number from 0 to 65535, not "${text ?? ''}".`);
      }
    } else if (Object.hasOwn(SWITCHES, flag)) {
      Object.assign(switches, SWITCHES[flag]);
    } else if (flag.startsWith('-')) {
      return fail(`Unknown option ${flag}.`);
    } else {
      positional.push(flag);
    }
  }

  if (positional.length === 0) return fail('Name the round file to open.');
  if (positional.length > 1) return fail(`Unexpected extra argument "${positional[1]}": one round file only.`);
  if ((switches.reuse || switches.fresh) && !switches.wait) return fail('--reuse and --fresh only go with --wait.');
  if (switches.reuse && switches.fresh) return fail('--reuse and --fresh cannot be used together: reuse returns the old decisions, fresh asks again.');
  const checked = resolveHostFlags({ target, publicUrl, publicFrameUrl, headerFlags, cookieFlags, injectCookieFlags, inject: switches.inject });
  if ('problem' in checked) return fail(checked.problem);
  if (taken.share && (publicUrl !== undefined || publicFrameUrl !== undefined)) return fail('--share makes the public address itself: use it, or --public-url for a tunnel you started.');
  return { kind: 'open', round: positional[0], ...checked.resolved, port, ...switches, ...(taken.share ? { share: taken.share } : {}) };
}

/** Command dispatch map conforming to mg-type-dispatch-map convention */
const COMMAND_PARSERS: Record<string, (args: string[]) => Parsed> = {
  open: parseOpen,
  ask: parseAsk,
  validate: parseValidate,
  schema: (rest) =>
    rest.length === 0 ? { kind: 'schema' } : fail('schema takes no argument.', 'Usage: deciboard schema'),
  example: (rest) =>
    rest.length === 0 || (rest.length === 1 && (KINDS as readonly string[]).includes(rest[0]))
      ? { kind: 'example', starter: (rest[0] ?? 'architecture') as Kind }
      : fail(rest.length > 1 ? 'example takes one kind.' : `"${rest[0]}" is not a kind of round.`, 'Usage: deciboard example [architecture|database|ui]'),
  enable: (rest) => ({ kind: 'enable', global: rest.includes('--global') }),
  disable: (rest) => ({ kind: 'disable', global: rest.includes('--global') }),
  hub: parseHub,
  ps: parsePs,
  stop: parseStop,
  history: parseHistory,
  export: parseExport,
  share: parseShare,
  receive: parseReceive,
  tunnel: parseTunnel,
  setup: parseSetup,
  doctor: parseDoctor,
  skill: parseSkill,
  shoot: parseShoot
};

export function parseArgs(argv: string[]): Parsed {
  const [command, ...rest] = argv;
  if (command !== undefined && ['--version', '-v', 'version'].includes(command)) {
    return { kind: 'version' };
  }
  if (command === undefined || ['help', '--help', '-h'].includes(command)) {
    return { kind: 'help' };
  }
  const handler = COMMAND_PARSERS[command];
  if (!handler) {
    return fail(`Unknown command "${command}". The commands are: open, ask, validate, schema, example, hub, ps, stop, history, export, share, tunnel, doctor, skill, shoot, enable, disable.`, USAGE);
  }
  return handler(rest);
}
