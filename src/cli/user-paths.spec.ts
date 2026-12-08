// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { disableRules, enableRules } from './enable';
import { resolveUserPath, userPathsFrom } from './user-paths';

let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('the user-level paths', () => {
  it('U1: Claude Code and Codex follow CLAUDE_CONFIG_DIR and CODEX_HOME, every other file stays under the home folder', () => {
    const at = (...parts: string[]) => join(...parts);
    expect(userPathsFrom({}, '/home/me')).toEqual({ home: '/home/me', claudeDir: at('/home/me', '.claude'), codexDir: at('/home/me', '.codex') });
    const moved = resolveUserPath(userPathsFrom({ CLAUDE_CONFIG_DIR: '/p/claude-a', CODEX_HOME: '/p/codex-a' }, '/home/me'));
    expect(moved('.claude/CLAUDE.md')).toBe(at('/p/claude-a', 'CLAUDE.md'));
    expect(moved('.claude/skills/deciboard/SKILL.md')).toBe(at('/p/claude-a', 'skills', 'deciboard', 'SKILL.md'));
    expect(moved('.codex/AGENTS.md')).toBe(at('/p/codex-a', 'AGENTS.md'));
    expect(moved('.gemini/GEMINI.md')).toBe(at('/home/me', '.gemini', 'GEMINI.md'));
    expect(moved('.agents/skills/deciboard/SKILL.md')).toBe(at('/home/me', '.agents', 'skills', 'deciboard', 'SKILL.md'));
    expect(userPathsFrom({ CLAUDE_CONFIG_DIR: '' }, '/home/me').claudeDir).toBe(at('/home/me', '.claude'));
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

  it('U3: a Claude Code rule file that is only an @import is followed, so the block goes where the rules are and the one-line file is left alone', () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-import-'));
    const home = join(dir, 'home');
    mkdirSync(join(home, '.claude'), { recursive: true });
    mkdirSync(join(dir, 'profile'));
    writeFileSync(join(home, '.claude/CLAUDE.md'), '# mine\n\nmy own rules\n');
    writeFileSync(join(dir, 'profile/CLAUDE.md'), '@~/.claude/CLAUDE.md\n');
    const resolve = resolveUserPath({ home, claudeDir: join(dir, 'profile'), codexDir: join(dir, 'codex') });
    expect(resolve('.claude/CLAUDE.md')).toBe(join(home, '.claude/CLAUDE.md'));
    enableRules({ global: true, targetDir: home, resolve });
    expect(readFileSync(join(dir, 'profile/CLAUDE.md'), 'utf8')).toBe('@~/.claude/CLAUDE.md\n');
    const rules = readFileSync(join(home, '.claude/CLAUDE.md'), 'utf8');
    expect(rules.startsWith('# mine\n\nmy own rules\n')).toBe(true);
    expect(rules).toContain('Deciboard Decision Gate');
    disableRules({ global: true, targetDir: home, resolve });
    expect(readFileSync(join(home, '.claude/CLAUDE.md'), 'utf8').trim()).toBe('# mine\n\nmy own rules');
  });

  it('U3: a rule file with real content, or none, is used as it is', () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-import-'));
    mkdirSync(join(dir, 'profile'));
    const resolve = resolveUserPath({ home: join(dir, 'home'), claudeDir: join(dir, 'profile'), codexDir: join(dir, 'codex') });
    expect(resolve('.claude/CLAUDE.md')).toBe(join(dir, 'profile/CLAUDE.md'));
    writeFileSync(join(dir, 'profile/CLAUDE.md'), '@~/other.md\nand a line of my own\n');
    expect(resolve('.claude/CLAUDE.md')).toBe(join(dir, 'profile/CLAUDE.md'));
  });
});
