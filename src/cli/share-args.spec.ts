// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseArgs } from './args';

describe('deciboard share: the command line', () => {
  it('A1: a source alone writes a file; nothing is published unless --gist is there', () => {
    expect(parseArgs(['share', 'api.round.json'])).toEqual({ kind: 'share', source: 'api.round.json', section: undefined, output: undefined, revision: undefined, gist: false, yes: false, answerable: false });
  });

  it('A1: --section, -o, --output, --revision, --gist and --yes', () => {
    expect(parseArgs(['share', 'alpha/2026-11-10-r1', '--section', 'infra', '-o', 'out.html', '--revision', '2', '--gist', '--yes'])).toEqual({
      kind: 'share',
      source: 'alpha/2026-11-10-r1',
      section: 'infra',
      output: 'out.html',
      revision: 2,
      gist: true,
      yes: true,
      answerable: false
    });
    expect(parseArgs(['share', 'r.json', '--output=out.html', '--gist'])).toMatchObject({ output: 'out.html', gist: true, yes: false });
  });

  it('A1: --yes alone is refused: it only answers the question that --gist asks', () => {
    const parsed = parseArgs(['share', 'r.json', '--yes']);
    expect(parsed.kind).toBe('error');
    expect(parsed.kind === 'error' && parsed.message).toContain('--gist');
  });

  it('A1: a missing source, a stray argument, an option without a value and an unknown option are refused with the usage', () => {
    for (const args of [[], ['--gist'], ['a.json', 'b.json'], ['a.json', '--section'], ['a.json', '-o'], ['a.json', '--revision', '0'], ['a.json', '--public'], ['a.json', '--format', 'md']]) {
      const parsed = parseArgs(['share', ...args]);
      expect(parsed.kind, args.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message).toContain('Usage: deciboard share');
    }
  });

  it('A1: share is in the list of commands', () => {
    const unknown = parseArgs(['nonsense']);
    expect(unknown.kind === 'error' && unknown.message).toContain('share');
  });
});
