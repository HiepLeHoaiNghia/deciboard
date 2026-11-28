// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseArgs } from './args';

describe('deciboard history: the command line', () => {
  it('A1: with no argument it lists everything', () => {
    expect(parseArgs(['history'])).toEqual({ kind: 'history', project: undefined, search: undefined, since: undefined });
  });

  it('A1: --project, --search and --since, with a space or an equals sign', () => {
    expect(parseArgs(['history', '--project', 'acme', '--search', 'retry queue', '--since', '2026-11-01'])).toEqual({
      kind: 'history',
      project: 'acme',
      search: 'retry queue',
      since: '2026-11-01'
    });
    expect(parseArgs(['history', '--project=alpha', '--search=sqs'])).toMatchObject({ project: 'alpha', search: 'sqs' });
  });

  it('A1: a date that is not YYYY-MM-DD, an option without a value and an unknown option are refused with the usage', () => {
    for (const args of [['--since', '11/01/2026'], ['--since', '2026-13-45'], ['--since'], ['--project'], ['--search'], ['--nope'], ['stray']]) {
      const parsed = parseArgs(['history', ...args]);
      expect(parsed.kind, args.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message).toContain('Usage: deciboard history');
    }
  });

  it('A1: show takes one id and an optional revision', () => {
    expect(parseArgs(['history', 'show', 'alpha/2026-11-10-r1'])).toEqual({ kind: 'history-show', id: 'alpha/2026-11-10-r1', revision: undefined });
    expect(parseArgs(['history', 'show', 'alpha/2026-11-10-r1', '--revision', '2'])).toMatchObject({ revision: 2 });
    for (const args of [['show'], ['show', 'a', 'b'], ['show', 'a', '--revision', '0'], ['show', 'a', '--revision', 'x']]) {
      expect(parseArgs(['history', ...args]).kind, args.join(' ')).toBe('error');
    }
  });

  it('A1: purge needs --older-than in whole days; --yes is the only way to skip the question', () => {
    expect(parseArgs(['history', 'purge', '--older-than', '90d'])).toEqual({ kind: 'history-purge', olderThanMs: 90 * 86_400_000, yes: false });
    expect(parseArgs(['history', 'purge', '--older-than=7d', '--yes'])).toEqual({ kind: 'history-purge', olderThanMs: 7 * 86_400_000, yes: true });
    for (const args of [['purge'], ['purge', '--older-than', '90'], ['purge', '--older-than', '0d'], ['purge', '--older-than', '2h'], ['purge', '--yes']]) {
      const parsed = parseArgs(['history', ...args]);
      expect(parsed.kind, args.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message).toContain('purge --older-than');
    }
  });

  it('A1: the command is in the help and in the list of commands', () => {
    const help = parseArgs(['help']);
    expect(help.kind).toBe('help');
    const unknown = parseArgs(['nonsense']);
    expect(unknown.kind === 'error' && unknown.message).toContain('history');
  });
});
