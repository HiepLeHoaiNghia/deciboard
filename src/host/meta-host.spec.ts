// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { roundOf } from '../core/lint-test-rounds';
import { startHost } from './server';

describe('the host and the meta of a round', () => {
  let dir: string;
  let repo: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-meta-host-'));
    repo = join(dir, 'acme');
    mkdirSync(repo);
    const run = (...args: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: repo, stdio: 'ignore' });
    run('init', '-q', '-b', 'feat/login');
    writeFileSync(join(repo, 'a.txt'), 'x');
    run('add', '.');
    run('commit', '-q', '-m', 'init');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const open = (round: unknown) => {
    const roundPath = join(dir, 'r.round.json');
    writeFileSync(roundPath, JSON.stringify(round));
    return { roundPath, host: startHost({ roundPath, port: 0, assets: { boardDir: dir, pageScript: null }, cwd: repo, now: () => '2026-11-09T10:00:00.000Z' }) };
  };
  const served = async (url: string) => (await (await fetch(`${url}round`)).json()) as { meta?: Record<string, string> };

  it('M2: /__rb/round has the filled meta and the round file is byte for byte what it was', async () => {
    const { roundPath, host } = open(roundOf());
    const before = readFileSync(roundPath, 'utf8');
    const running = await host;
    try {
      expect((await served(running.url)).meta).toEqual({ repo: 'acme', branch: 'feat/login', createdAt: '2026-11-09T10:00:00.000Z' });
      expect(readFileSync(roundPath, 'utf8')).toBe(before);
    } finally {
      await running.close();
    }
  });

  it('M2b: a round without meta stays valid and what the host serves for the rest is unchanged', async () => {
    const round = roundOf();
    const { host } = open(round);
    const running = await host;
    try {
      const { meta, ...rest } = (await served(running.url)) as Record<string, unknown>;
      expect(meta).toBeDefined();
      expect(rest).toEqual(JSON.parse(JSON.stringify(round)));
    } finally {
      await running.close();
    }
  });
});
