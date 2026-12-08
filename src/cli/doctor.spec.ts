// @vitest-environment node
// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CloudflaredEnv } from '../tunnel/cloudflared-install';

import { parseArgs } from './args';
import type { Io } from './io';
import { run } from './run';

describe('deciboard doctor', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-doctor-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const built = () => {
    mkdirSync(join(dir, 'board'), { recursive: true });
    mkdirSync(join(dir, 'page'), { recursive: true });
    writeFileSync(join(dir, 'board', 'board.js'), '');
    writeFileSync(join(dir, 'page', 'review-board-page.js'), '');
  };
  const env = (cloudflared: CloudflaredEnv | undefined, extra: Partial<Io> = {}) => {
    const out: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: () => undefined, assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, commandDir: dir, cloudflared, ...extra };
    return { io, out: () => out.join('') };
  };
  const cf = (present: string[]): CloudflaredEnv => ({ platform: 'darwin', has: async (p) => present.includes(p), run: vi.fn(async () => 0) });

  it('D1: it parses with or without --json and refuses anything else', () => {
    expect(parseArgs(['doctor'])).toEqual({ kind: 'doctor', json: false });
    expect(parseArgs(['doctor', '--json'])).toEqual({ kind: 'doctor', json: true });
    for (const args of [['--nope'], ['extra']]) expect(parseArgs(['doctor', ...args]).kind).toBe('error');
  });

  it('D2: all fine: exit 0 and the line that tells the next step', async () => {
    built();
    const e = env(cf(['cloudflared']));
    expect((await run(['doctor'], e.io)).code).toBe(0);
    expect(e.out()).toContain('✓ The board is built');
    expect(e.out()).toContain('✓ A tunnel for share links (cloudflared)');
    expect(e.out()).toContain('--share');
  });

  it('D3: cloudflared missing is a to-do with the one command, not a failure of the board; exit 1 so a script can tell', async () => {
    built();
    const e = env(cf(['brew']));
    expect((await run(['doctor'], e.io)).code).toBe(1);
    expect(e.out()).toContain('! A tunnel for share links (cloudflared)');
    expect(e.out()).toContain('fix: brew install cloudflared');
  });

  it('D4: a board that is not built is broken and says how to build it; --json lists every check', async () => {
    const e = env(cf(['cloudflared']));
    expect((await run(['doctor', '--json'], e.io)).code).toBe(1);
    const report = JSON.parse(e.out());
    expect(report.ok).toBe(false);
    expect(report.checks.find((check: { id: string }) => check.id === 'build')).toMatchObject({ state: 'broken' });
    expect(report.checks.map((check: { id: string }) => check.id)).toEqual(['node', 'build', 'tunnel']);
  });

  it('D5: a machine where an agent is present but not set up shows a to-do that names deciboard setup', async () => {
    built();
    const home = join(dir, 'home');
    mkdirSync(join(home, '.claude'), { recursive: true });
    const machine: NonNullable<Io['machine']> = { home, claudeDir: join(home, '.claude'), codexDir: join(home, '.codex'), exec: async () => ({ code: 1, out: '' }), onPath: (name) => name === 'claude' };
    const todo = env(cf(['cloudflared']), { machine });
    expect((await run(['doctor'], todo.io)).code).toBe(1);
    expect(todo.out()).toContain('! Your AI agents know Deciboard');
    expect(todo.out()).toContain('fix: deciboard setup');
  });
});
