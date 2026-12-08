// @vitest-environment node
// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
import { PassThrough } from 'node:stream';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { askYesNo } from './confirm';

/** Runs askYesNo with a made-up terminal: what is written to it, and whether it is then closed. */
function ask(lines: string[], end: boolean) {
  const input = new PassThrough();
  vi.spyOn(process, 'stdin', 'get').mockReturnValue(input as unknown as typeof process.stdin);
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const answer = askYesNo('Install it?\n');
  for (const line of lines) input.write(`${line}\n`);
  if (end) input.end();
  return answer;
}

afterEach(() => vi.restoreAllMocks());

describe('asking yes or no on the terminal', () => {
  it('Y1: y and yes (any case) are yes; anything else, an empty line included, is no', async () => {
    expect(await ask(['y'], false)).toBe(true);
    expect(await ask(['YES'], false)).toBe(true);
    expect(await ask(['n'], false)).toBe(false);
    expect(await ask([''], false)).toBe(false);
    expect(await ask(['sure'], false)).toBe(false);
  });

  it('Y2: a terminal that closes with no answer (Ctrl+D, an ended pipe) is a no, not a wait for ever', async () => {
    expect(await ask([], true)).toBe(false);
  });

  it('Y3: an answer followed by the end of the input is still the answer', async () => {
    expect(await ask(['y'], true)).toBe(true);
  });
});
