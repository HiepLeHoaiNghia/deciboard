// living-docs-exempt — this repo has no docs/features; docs/page-device.md is updated in the same change. plan-exempt — issue 39
import { splitFlag } from './arg-util';
import { resolveHostFlags } from './host-flags';
import type { TargetHeaders } from './target-headers';

export type ShootParsed =
  | { kind: 'shoot'; round: string; target: string; device: string; write: boolean; targetHeaders?: TargetHeaders }
  | { kind: 'error'; message: string };

export const SHOOT_USAGE = 'Usage: deciboard shoot <round.json> --target <url> --device "iPhone 13" [--write] [--header "Name: value"] [--cookie "a=b"]';
const fail = (message: string): ShootParsed => ({ kind: 'error', message: `${message}\n${SHOOT_USAGE}` });

const VALUE_FLAGS = ['--target', '--device', '--header', '--cookie'];

export function parseShoot(args: string[]): ShootParsed {
  const positional: string[] = [];
  const headers: string[] = [];
  const cookies: string[] = [];
  const given: Record<string, string> = {};
  let write = false;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (flag === '--write') {
      write = true;
      continue;
    }
    if (!VALUE_FLAGS.includes(flag)) {
      if (flag.startsWith('-')) return fail(`Unknown option ${flag}.`);
      positional.push(flag);
      continue;
    }
    const value = inline ?? args[++at];
    if (value === undefined || (value.startsWith('-') && flag !== '--header')) return fail(`${flag} needs a value.`);
    if (flag === '--header') headers.push(value);
    if (flag === '--cookie') cookies.push(value);
    if (flag !== '--header' && flag !== '--cookie') given[flag] = value;
  }
  if (positional.length !== 1) return fail('shoot takes one round file.');
  if (!given['--target']) return fail('shoot needs --target <url>: the page it takes the pictures of.');
  if (!given['--device']) return fail('shoot needs --device "<name>": a Playwright device such as "iPhone 13" or "Pixel 5".');
  const checked = resolveHostFlags({ target: given['--target'], headerFlags: headers, cookieFlags: cookies, injectCookieFlags: [], inject: true });
  if ('problem' in checked) return fail(checked.problem);
  const { target, targetHeaders } = checked.resolved;
  return { kind: 'shoot', round: positional[0], target: target ?? '', device: given['--device'], write, ...(targetHeaders ? { targetHeaders } : {}) };
}
