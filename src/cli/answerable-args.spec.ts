// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { parseArgs } from './args';

describe('share --answerable and receive on the command line', () => {
  it('N1: --answerable takes the round file and -o, and nothing that belongs to the read-only snapshot', () => {
    expect(parseArgs(['share', 'r.json', '--answerable', '-o', 'x.html'])).toMatchObject({ kind: 'share', source: 'r.json', output: 'x.html', answerable: true, gist: false });
    expect(parseArgs(['share', 'r.json'])).toMatchObject({ kind: 'share', answerable: false });
    for (const rest of [['--gist'], ['--section', 'g'], ['--revision', '2']]) {
      expect(parseArgs(['share', 'r.json', '--answerable', ...rest])).toMatchObject({ kind: 'error', message: expect.stringContaining('--answerable') });
    }
  });

  it('N2: receive takes the reply and the round, in that order, and refuses anything else with its usage', () => {
    expect(parseArgs(['receive', 'reply.json', 'r.json'])).toEqual({ kind: 'receive', reply: 'reply.json', round: 'r.json' });
    for (const args of [['receive'], ['receive', 'reply.json'], ['receive', 'a', 'b', 'c'], ['receive', 'a', 'b', '--force']]) {
      expect(parseArgs(args)).toMatchObject({ kind: 'error', message: expect.stringContaining('Usage: deciboard receive <reply.json> <round.json>') });
    }
  });
});
