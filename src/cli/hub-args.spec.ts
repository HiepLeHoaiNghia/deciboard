// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseArgs, USAGE } from './args';

const error = (argv: string[]): string => {
  const parsed = parseArgs(argv);
  expect(parsed.kind, argv.join(' ')).toBe('error');
  return parsed.kind === 'error' ? parsed.message : '';
};

describe('hub, ps and stop on the command line', () => {
  it('C1: hub has a default port, no browser and, above all, no desktop notification unless asked', () => {
    expect(parseArgs(['hub'])).toEqual({ kind: 'hub', port: 4700, open: false, notify: false });
    expect(parseArgs(['hub', '--port', '4999', '--open', '--notify'])).toEqual({ kind: 'hub', port: 4999, open: true, notify: true });
    expect(parseArgs(['hub', '--port=0'])).toMatchObject({ port: 0 });
  });

  it('C1: hub refuses a bad port and anything it does not know', () => {
    expect(error(['hub', '--port', 'abc'])).toMatch(/port/i);
    expect(error(['hub', '--port', '70000'])).toMatch(/port/i);
    expect(error(['hub', '--bogus'])).toMatch(/--bogus/);
    expect(error(['hub', 'extra'])).toMatch(/hub/i);
  });

  it('C1: ps takes no argument', () => {
    expect(parseArgs(['ps'])).toEqual({ kind: 'ps' });
    expect(error(['ps', 'x'])).toMatch(/ps/i);
  });

  it('C1: stop takes one board id, or --stale with an optional age', () => {
    expect(parseArgs(['stop', 'b-1a2b'])).toEqual({ kind: 'stop', id: 'b-1a2b', stale: false, olderThanMs: undefined });
    expect(parseArgs(['stop', '--stale'])).toEqual({ kind: 'stop', id: undefined, stale: true, olderThanMs: undefined });
    expect(parseArgs(['stop', '--stale', '--older-than', '12h'])).toEqual({ kind: 'stop', id: undefined, stale: true, olderThanMs: 12 * 3_600_000 });
    expect(parseArgs(['stop', '--stale', '--older-than=30m'])).toMatchObject({ olderThanMs: 30 * 60_000 });
  });

  it('C1: stop refuses nothing-to-stop, both at once, a bad age, and --older-than without --stale', () => {
    expect(error(['stop'])).toMatch(/stop/i);
    expect(error(['stop', 'b-1', '--stale'])).toMatch(/stop/i);
    expect(error(['stop', '--stale', '--older-than', 'soon'])).toMatch(/older-than/i);
    expect(error(['stop', 'b-1', '--older-than', '1h'])).toMatch(/older-than/i);
    expect(error(['stop', 'a', 'b'])).toMatch(/stop/i);
  });

  it('the usage text lists the three commands', () => {
    for (const line of ['deciboard hub', 'deciboard ps', 'deciboard stop']) expect(USAGE).toContain(line);
  });
});
