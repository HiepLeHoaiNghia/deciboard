// plan: projects/deciboard/plans/share-link (CLI). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { parsePublicOrigin } from '../host/public-origins';
import type { ShareAccess, ShareExpiry } from '../share/share-store';

import { splitFlag } from './arg-util';

export type ShareLinkParsed =
  | { kind: 'share-link'; round: string; origin: string; access: ShareAccess; expiry: ShareExpiry }
  | { kind: 'share-list'; round: string | undefined }
  | { kind: 'share-revoke'; id: string }
  | { kind: 'error'; message: string };

/** The words after `share` that mean a link, not a snapshot of the decisions. */
export const LINK_WORDS = ['link', 'list', 'revoke'] as const;

const USAGE = [
  'Usage: deciboard share link <round.json> --public-url <origin> [--access view|answer] [--expires 7d|never|submit|<N>d]',
  '       deciboard share list [<round.json>]',
  '       deciboard share revoke <id>'
].join('\n');
const fail = (message: string): ShareLinkParsed => ({ kind: 'error', message: `${message}\n${USAGE}` });

/** `never`, `submit`, or a number of days from 1 to 365 (`7d`). */
export function parseExpires(text: string): ShareExpiry | undefined {
  if (text === 'never' || text === 'submit') return { kind: text };
  const days = /^([1-9]\d{0,2})d$/.exec(text);
  return days && Number(days[1]) <= 365 ? { kind: 'days', days: Number(days[1]) } : undefined;
}

export function parseShareLink(word: (typeof LINK_WORDS)[number], args: string[]): ShareLinkParsed {
  const positional: string[] = [];
  const given: Record<string, string> = {};
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (['--public-url', '--access', '--expires'].includes(flag)) {
      const value = inline ?? args[++at];
      if (value === undefined || value.startsWith('-')) return fail(`${flag} needs a value.`);
      given[flag] = value;
    } else if (flag.startsWith('-')) {
      return fail(`Unknown option ${flag}.`);
    } else {
      positional.push(flag);
    }
  }
  if (word !== 'link' && Object.keys(given).length > 0) return fail(`${Object.keys(given)[0]} belongs to "share link".`);
  if (positional.length > 1) return fail(`Unexpected extra argument "${positional[1]}".`);
  if (word === 'list') return { kind: 'share-list', round: positional[0] };
  if (word === 'revoke') return positional[0] ? { kind: 'share-revoke', id: positional[0] } : fail('Name the id of the link to stop (see "deciboard share list").');
  if (!positional[0]) return fail('Name the round file the link opens.');
  if (given['--public-url'] === undefined) return fail('--public-url is needed: the address your tunnel gives, for example https://decide.example.com.');
  const origin = parsePublicOrigin(given['--public-url'], '--public-url');
  if ('problem' in origin) return fail(origin.problem);
  const access = given['--access'] ?? 'view';
  if (access !== 'view' && access !== 'answer') return fail(`--access is view or answer, not "${access}".`);
  const expiry = parseExpires(given['--expires'] ?? '7d');
  if (!expiry) return fail(`--expires is 7d (any number of days up to 365), never or submit, not "${given['--expires']}".`);
  return { kind: 'share-link', round: positional[0], origin: origin.origin, access, expiry };
}
