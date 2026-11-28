// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseArgs } from './args';

describe('deciboard skill: the command line', () => {
  it('A1: install, with --global and --force as options', () => {
    expect(parseArgs(['skill', 'install'])).toEqual({ kind: 'skill', global: false, force: false });
    expect(parseArgs(['skill', 'install', '--global', '--force'])).toEqual({ kind: 'skill', global: true, force: true });
  });

  it('A1: anything else is refused with the usage', () => {
    for (const args of [[], ['uninstall'], ['install', '--nope'], ['install', 'extra'], ['--global']]) {
      const parsed = parseArgs(['skill', ...args]);
      expect(parsed.kind, args.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message).toContain('Usage: deciboard skill install');
    }
  });

  it('A1: skill is in the list of commands', () => {
    const unknown = parseArgs(['nonsense']);
    expect(unknown.kind === 'error' && unknown.message).toContain('skill');
  });
});
