// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
export type ReceiveParsed = { kind: 'receive'; reply: string; round: string } | { kind: 'error'; message: string };

const USAGE = 'Usage: deciboard receive <reply.json> <round.json>';

/** `receive <reply> <round>`: the file the other person sent back, and the round file it answers. */
export function parseReceive(args: string[]): ReceiveParsed {
  const flag = args.find((arg) => arg.startsWith('-'));
  if (flag !== undefined) return { kind: 'error', message: `Unknown option ${flag}.\n${USAGE}` };
  if (args.length !== 2) return { kind: 'error', message: `receive takes the reply file and the round file.\n${USAGE}` };
  return { kind: 'receive', reply: args[0], round: args[1] };
}
