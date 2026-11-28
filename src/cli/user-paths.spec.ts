// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { disableRules, enableRules } from './enable';
import { resolveUserPath, userPathsFrom } from './user-paths';

let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('the user-level paths', () => {
  it('U1: Claude Code and Codex follow CLAUDE_CONFIG_DIR and CODEX_HOME, every other file stays under the home folder', () => {
    expect(userPathsFrom({}, '/home/me')).toEqual({ home: '/home/me', claudeDir: '/home/me/.claude', codexDir: '/home/me/.codex' });
    const moved = resolveUserPath(userPathsFrom({ CLAUDE_CONFIG_DIR: '/p/claude-a', CODEX_HOME: '/p/codex-a' }, '/home/me'));
    expect(moved('.claude/CLAUDE.md')).toBe('/p/claude-a/CLAUDE.md');
    expect(moved('.claude/skills/deciboard/SKILL.md')).toBe('/p/claude-a/skills/deciboard/SKILL.md');
    expect(moved('.codex/AGENTS.md')).toBe('/p/codex-a/AGENTS.md');
    expect(moved('.gemini/GEMINI.md')).toBe('/home/me/.gemini/GEMINI.md');
    expect(moved('.agents/skills/deciboard/SKILL.md')).toBe('/home/me/.agents/skills/deciboard/SKILL.md');
    expect(userPathsFrom({ CLAUDE_CONFIG_DIR: '' }, '/home/me').claudeDir).toBe('/home/me/.claude');
  });

  it('U2: `enable` and `disable` with a resolver write and remove the same files `setup` does, in the moved folders', () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-paths-'));
    const resolve = resolveUserPath({ home: join(dir, 'home'), claudeDir: join(dir, 'profile/claude'), codexDir: join(dir, 'profile/codex') });
    mkdirSync(join(dir, 'home'));
    const written = enableRules({ global: true, targetDir: join(dir, 'home'), resolve });
    expect(written.created.sort()).toEqual(['.claude/CLAUDE.md', '.codex/AGENTS.md', '.gemini/GEMINI.md', '.omp/agent/AGENTS.md']);
    expect(readFileSync(join(dir, 'profile/claude/CLAUDE.md'), 'utf8')).toContain('Deciboard Decision Gate');
    expect(existsSync(join(dir, 'home/.claude'))).toBe(false);
    const removed = disableRules({ global: true, targetDir: join(dir, 'home'), resolve });
    expect(removed.removed.sort()).toEqual(['.claude/CLAUDE.md', '.codex/AGENTS.md', '.gemini/GEMINI.md', '.omp/agent/AGENTS.md']);
    expect(existsSync(join(dir, 'profile/claude/CLAUDE.md'))).toBe(false);
  });
});
