// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseArgs } from './args';

describe('deciboard export: the command line', () => {
  it('A1: a source and a format', () => {
    expect(parseArgs(['export', 'api.round.json', '--format', 'md'])).toEqual({ kind: 'export', source: 'api.round.json', format: 'md', section: undefined, output: undefined, revision: undefined });
    expect(parseArgs(['export', 'api.round.json', '--format=html'])).toMatchObject({ format: 'html' });
  });

  it('A1: --section, -o and --output, and --revision for a history id', () => {
    expect(parseArgs(['export', 'alpha/2026-11-10-r1', '--format', 'md', '--section', 'infra', '-o', 'out.md', '--revision', '2'])).toEqual({
      kind: 'export',
      source: 'alpha/2026-11-10-r1',
      format: 'md',
      section: 'infra',
      output: 'out.md',
      revision: 2
    });
    expect(parseArgs(['export', 'r.json', '--format', 'html', '--output=out.html'])).toMatchObject({ output: 'out.html' });
  });

  it('A1: a missing source, a missing or unknown format, an option without a value and a stray argument are refused with the usage', () => {
    for (const args of [[], ['--format', 'md'], ['r.json'], ['r.json', '--format', 'pdf'], ['r.json', '--format'], ['r.json', '--format', 'md', '--section'], ['r.json', '--format', 'md', '-o'], ['r.json', 'x.json', '--format', 'md'], ['r.json', '--format', 'md', '--nope'], ['r.json', '--format', 'md', '--revision', '0']]) {
      const parsed = parseArgs(['export', ...args]);
      expect(parsed.kind, args.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message).toContain('Usage: deciboard export');
    }
  });

  it('A1: export is in the list of commands', () => {
    const unknown = parseArgs(['nonsense']);
    expect(unknown.kind === 'error' && unknown.message).toContain('export');
  });
});
