// plan: projects/deciboard/plans/tunnel-setup (P7). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { parseVia } from '../tunnel/providers';
import type { ShareTunnelSpec } from '../tunnel/share-tunnel';

import { splitFlag } from './arg-util';

/** The flags that take a value, and the field of the spec each one fills. */
const VALUE_FLAGS = { '--share-cmd': 'command', '--share-match': 'match', '--share-via': 'via' } as const;
type ValueFlag = keyof typeof VALUE_FLAGS;
const isValueFlag = (flag: string): flag is ValueFlag => Object.hasOwn(VALUE_FLAGS, flag);

/**
 * Takes `--share`, `--share-cmd <command>`, `--share-match <regex>` and `--share-via <services>` out of the arguments of `open` or `ask` and says
 * what they ask for: a tunnel the command starts itself, so there is nothing to set up first. The other arguments go on to the usual parser.
 */
export function takeShareFlags(args: string[]): { rest: string[]; share?: ShareTunnelSpec } | { problem: string } {
  const rest: string[] = [];
  let on = false;
  const given: Partial<Record<ValueFlag, string>> = {};
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (flag === '--share') {
      on = true;
    } else if (isValueFlag(flag)) {
      const value = inline ?? args[++at];
      if (value === undefined || value === '') return { problem: `${flag} needs a value.` };
      given[flag] = value;
    } else {
      rest.push(args[at]);
    }
  }
  const command = given['--share-cmd'];
  const match = given['--share-match'];
  const viaText = given['--share-via'];
  if (match !== undefined && command === undefined) return { problem: '--share-match goes with --share-cmd: it says where in what the command prints the address is.' };
  if (command !== undefined && !command.includes('{port}')) return { problem: '--share-cmd needs {port} in it: the port of the board the tunnel must forward.' };
  if (viaText !== undefined && command !== undefined) return { problem: '--share-via names services deciboard knows; --share-cmd is your own command: use one of them.' };
  let via: string[] | undefined;
  if (viaText !== undefined) {
    const parsed = parseVia(viaText);
    if ('problem' in parsed) return parsed;
    via = parsed.ids;
  }
  if (!on && command === undefined && via === undefined) return { rest };
  return { rest, share: { ...(command === undefined ? {} : { command }), ...(match === undefined ? {} : { match }), ...(via === undefined ? {} : { via }) } };
}
