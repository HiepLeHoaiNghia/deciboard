// plan: projects/deciboard/plans/tunnel-setup (P7). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { ShareTunnelSpec } from '../tunnel/share-tunnel';

import { splitFlag } from './arg-util';

/**
 * Takes `--share`, `--share-cmd <command>` and `--share-match <regex>` out of the arguments of `open` or `ask` and says what they ask
 * for: a tunnel the command starts itself, so there is nothing to set up first. The other arguments go on to the usual parser.
 */
export function takeShareFlags(args: string[]): { rest: string[]; share?: ShareTunnelSpec } | { problem: string } {
  const rest: string[] = [];
  let on = false;
  let command: string | undefined;
  let match: string | undefined;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (flag === '--share') on = true;
    else if (flag === '--share-cmd' || flag === '--share-match') {
      const value = inline ?? args[++at];
      if (value === undefined || value === '') return { problem: `${flag} needs a value.` };
      if (flag === '--share-cmd') command = value;
      else match = value;
    } else rest.push(args[at]);
  }
  if (match !== undefined && command === undefined) return { problem: '--share-match goes with --share-cmd: it says where in what the command prints the address is.' };
  if (command !== undefined && !command.includes('{port}')) return { problem: '--share-cmd needs {port} in it: the port of the board the tunnel must forward.' };
  return on || command !== undefined ? { rest, share: { ...(command === undefined ? {} : { command }), ...(match === undefined ? {} : { match }) } } : { rest };
}
