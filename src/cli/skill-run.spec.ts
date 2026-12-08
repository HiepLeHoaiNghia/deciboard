// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Io } from './io';
import { run } from './run';
import { SKILL_FILES, SKILL_TEXT } from './skill';

describe('deciboard skill install through run()', () => {
  let dir: string;
  const env = () => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (text) => void out.push(text), err: (text) => void err.push(text), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, cwd: join(dir, 'project'), home: join(dir, 'home') };
    return { io, out, err };
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-skill-run-'));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it('C1: it writes into the working folder, says which files, and exits 0', async () => {
    const o = env();
    expect((await run(['skill', 'install'], o.io)).code).toBe(0);
    for (const relative of SKILL_FILES) {
      expect(readFileSync(join(dir, 'project', relative), 'utf8')).toBe(SKILL_TEXT[relative]);
      expect(o.out.join('')).toContain(relative);
    }
    expect(existsSync(join(dir, 'home'))).toBe(false);
  });

  it('C1: --global writes into the home folder and not into the project', async () => {
    const o = env();
    expect((await run(['skill', 'install', '--global'], o.io)).code).toBe(0);
    for (const relative of SKILL_FILES) expect(readFileSync(join(dir, 'home', relative), 'utf8')).toBe(SKILL_TEXT[relative]);
    expect(existsSync(join(dir, 'project'))).toBe(false);
  });

  it('C1: a file that was edited is refused: exit 1, it says --force, and the file is untouched', async () => {
    await run(['skill', 'install'], env().io);
    const mine = join(dir, 'project', SKILL_FILES[0]);
    writeFileSync(mine, 'mine');
    const o = env();
    expect((await run(['skill', 'install'], o.io)).code).toBe(1);
    expect(o.err.join('')).toContain('--force');
    expect(readFileSync(mine, 'utf8')).toBe('mine');
    expect((await run(['skill', 'install', '--force'], env().io)).code).toBe(0);
    expect(readFileSync(mine, 'utf8')).toBe(SKILL_TEXT[SKILL_FILES[0]]);
  });

  it('C1: running it twice says unchanged the second time', async () => {
    await run(['skill', 'install'], env().io);
    const o = env();
    expect((await run(['skill', 'install'], o.io)).code).toBe(0);
    expect(o.out.join('')).toMatch(/unchanged/i);
  });

  it('C2: --global with the real home follows CLAUDE_CONFIG_DIR for Claude Code, like setup, and writes nothing to ~/.claude', async () => {
    vi.stubEnv('HOME', join(dir, 'realhome'));
    vi.stubEnv('USERPROFILE', join(dir, 'realhome'));
    vi.stubEnv('CLAUDE_CONFIG_DIR', join(dir, 'claude-moved'));
    const o = env();
    expect((await run(['skill', 'install', '--global'], { ...o.io, home: undefined })).code).toBe(0);
    expect(existsSync(join(dir, 'claude-moved/skills/deciboard/SKILL.md'))).toBe(true);
    expect(existsSync(join(dir, 'realhome/.agents/skills/deciboard-setup/SKILL.md'))).toBe(true);
    expect(existsSync(join(dir, 'realhome/.claude'))).toBe(false);
  });
});
