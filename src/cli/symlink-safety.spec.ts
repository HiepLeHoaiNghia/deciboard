// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { disableRules, enableRules } from './enable';
import type { Io } from './io';
import { run } from './run';
import { symlinkOnWay } from './safe-path';
import { installSkill } from './skill';

// A project that was cloned is not the person's own: a symbolic link in it can point at any file of theirs.

let dir = '';
let project = '';
let outside = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'deci-links-'));
  project = join(dir, 'project');
  outside = join(dir, 'outside');
  mkdirSync(project);
  mkdirSync(outside);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('writing rules and skills into a project that holds symbolic links', () => {
  it('S1: a rule file that is a link to a file of the person is not written through, and the other files are written', () => {
    writeFileSync(join(outside, 'zshrc'), 'export A=1\n');
    symlinkSync(join(outside, 'zshrc'), join(project, 'AGENTS.md'));
    const result = enableRules({ targetDir: project });
    expect(result.skipped).toEqual(['AGENTS.md']);
    expect(readFileSync(join(outside, 'zshrc'), 'utf8')).toBe('export A=1\n');
    expect(existsSync(join(project, 'CLAUDE.md'))).toBe(true);
  });

  it('S2: a folder that is a link is not written into, and a link to nothing is not followed to create its target', () => {
    mkdirSync(join(project, '.cursor'));
    symlinkSync(outside, join(project, '.cursor/rules'));
    symlinkSync(join(outside, 'not-there'), join(project, 'GEMINI.md'));
    const result = enableRules({ targetDir: project });
    expect(result.skipped.sort()).toEqual(['.cursor/rules/deciboard.mdc', 'GEMINI.md']);
    expect(readdirSync(outside)).toEqual([]);
  });

  it('S3: disable leaves a link alone, and the file behind it', () => {
    writeFileSync(join(outside, 'keep.mdc'), 'mine\n');
    mkdirSync(join(project, '.cursor'));
    symlinkSync(outside, join(project, '.cursor/rules'));
    symlinkSync(join(outside, 'keep.mdc'), join(project, 'CLAUDE.md'));
    const result = disableRules({ targetDir: project });
    expect(result.skipped.sort()).toEqual(['.cursor/rules/deciboard.mdc', 'CLAUDE.md']);
    expect(readFileSync(join(outside, 'keep.mdc'), 'utf8')).toBe('mine\n');
    expect(existsSync(join(project, 'CLAUDE.md'))).toBe(true);
  });

  it('S4: a skill place behind a link is not written in a project; the same place is written for --global, where the links are the person\'s own', () => {
    symlinkSync(outside, join(project, '.agents'));
    const inProject = installSkill({ targetDir: project, inProject: true });
    expect(inProject.unsafe.length).toBeGreaterThan(0);
    expect(existsSync(join(outside, 'skills'))).toBe(false);
    const own = installSkill({ targetDir: project });
    expect(own.unsafe).toEqual([]);
    expect(existsSync(join(outside, 'skills/deciboard/SKILL.md'))).toBe(true);
  });

  it('S5: with --global a rule file the person made a link to their own notes is written through, as before', () => {
    const home = join(dir, 'home');
    mkdirSync(join(home, '.claude'), { recursive: true });
    writeFileSync(join(outside, 'claude-global.md'), '# my rules\n');
    symlinkSync(join(outside, 'claude-global.md'), join(home, '.claude/CLAUDE.md'));
    const result = enableRules({ global: true, targetDir: home });
    expect(result.skipped).toEqual([]);
    expect(readFileSync(join(outside, 'claude-global.md'), 'utf8')).toMatch(/^# my rules\n\n[\s\S]*Deciboard Decision Gate/);
  });

  it('S6: `deciboard enable` says what it left alone and exits 1', async () => {
    symlinkSync(join(outside, 'x'), join(project, 'AGENTS.md'));
    vi.spyOn(process, 'cwd').mockReturnValue(project);
    const err: string[] = [];
    const io: Io = { out: () => undefined, err: (text) => void err.push(text), assets: { boardDir: '', pageScript: null }, openBrowser: () => undefined, commandDir: dir };
    expect((await run(['enable'], io)).code).toBe(1);
    expect(err.join('')).toContain('AGENTS.md is, or sits under, a symbolic link');
    expect(existsSync(join(outside, 'x'))).toBe(false);
  });

  it('S7: symlinkOnWay finds the first link on the way, the path itself included, and nothing where nothing exists', () => {
    mkdirSync(join(project, 'a'));
    symlinkSync(outside, join(project, 'a/b'));
    expect(symlinkOnWay(project, join(project, 'a/b/c/d.txt'))).toBe(join(project, 'a/b'));
    expect(symlinkOnWay(project, join(project, 'a/new/d.txt'))).toBeUndefined();
    expect(symlinkOnWay(project, join(project, 'missing'))).toBeUndefined();
  });
});
