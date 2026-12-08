// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { splitFlag } from './arg-util';
import { LINK_WORDS, parseShareLink, type ShareLinkParsed } from './share-link-args';

export type ShareParsed =
  | { kind: 'share'; source: string; section: string | undefined; output: string | undefined; revision: number | undefined; gist: boolean; yes: boolean }
  | ShareLinkParsed
  | { kind: 'error'; message: string };

const USAGE = 'Usage: deciboard share <round.json | history id> [--section ID] [-o FILE] [--revision N] [--gist [--yes]]';
const fail = (message: string): ShareParsed => ({ kind: 'error', message: `${message}\n${USAGE}` });

export function parseShare(args: string[]): ShareParsed {
  const [first, ...rest] = args;
  if ((LINK_WORDS as readonly string[]).includes(first)) return parseShareLink(first as (typeof LINK_WORDS)[number], rest);
  const sources: string[] = [];
  let section: string | undefined;
  let output: string | undefined;
  let revision: number | undefined;
  let gist = false;
  let yes = false;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (['--section', '-o', '--output', '--revision'].includes(flag)) {
      const value = inline ?? args[++at];
      if (value === undefined || value.startsWith('-')) return fail(`${flag} needs a value.`);
      if (flag === '--section') section = value;
      else if (flag === '--revision') {
        if (!/^[1-9]\d*$/.test(value)) return fail(`--revision needs a whole number from 1, not "${value}".`);
        revision = Number(value);
      } else output = value;
    } else if (flag === '--gist') {
      gist = true;
    } else if (flag === '--yes') {
      yes = true;
    } else if (flag.startsWith('-')) {
      return fail(`Unknown option ${flag}.`);
    } else {
      sources.push(flag);
    }
  }
  if (sources.length === 0) return fail('Name the round file or the history id to share.');
  if (sources.length > 1) return fail(`Unexpected extra argument "${sources[1]}": one source only.`);
  if (yes && !gist) return fail('--yes only answers the question that --gist asks; add --gist, or leave --yes out.');
  return { kind: 'share', source: sources[0], section, output, revision, gist, yes };
}
