import { describe, expect, it } from 'vitest';

import { AGENTS_RULE, CLAUDE_RULE, CURSOR_MDC } from './enable';

describe('the rules written by deciboard enable', () => {
  it.each([
    ['CLAUDE.md', CLAUDE_RULE],
    ['AGENTS.md', AGENTS_RULE],
    ['.cursor/rules', CURSOR_MDC]
  ])('E1: %s says what to do when a person asks for a revision', (_name, rule) => {
    expect(rule).toContain('revision-requested');
    expect(rule).toMatch(/exit code 6/i);
    expect(rule).toMatch(/only (the )?item/i);
    expect(rule).toMatch(/present it again/i);
  });
});
