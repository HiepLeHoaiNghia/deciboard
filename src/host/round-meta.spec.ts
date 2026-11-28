// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { roundOf } from '../core/lint-test-rounds';
import { fillMeta } from './round-meta';

const NOW = '2026-11-09T10:00:00.000Z';
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, stdio: 'ignore' });

describe('fillMeta', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-meta-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const repo = (name = 'acme', branch = 'feat/login') => {
    const root = join(dir, name);
    mkdirSync(root);
    git(root, 'init', '-q', '-b', branch);
    writeFileSync(join(root, 'a.txt'), 'x');
    git(root, 'add', '.');
    git(root, 'commit', '-q', '-m', 'init');
    return root;
  };

  it('M1: in a git repo it adds repo (the folder name), branch and createdAt, and nothing else', async () => {
    const meta = (await fillMeta(roundOf(), repo(), NOW)).meta;
    expect(meta).toEqual({ repo: 'acme', branch: 'feat/login', createdAt: NOW });
  });

  it('M1b: from a sub-folder of the repo it still finds the repo root', async () => {
    const root = repo();
    mkdirSync(join(root, 'src'));
    expect((await fillMeta(roundOf(), join(root, 'src'), NOW)).meta?.repo).toBe('acme');
  });

  it('M3: a value written in the round wins, field by field; the others are filled', async () => {
    const round = { ...roundOf(), meta: { branch: 'my-branch', project: 'p', createdAt: '2026-01-01T00:00:00Z' } };
    expect((await fillMeta(round, repo(), NOW)).meta).toEqual({ repo: 'acme', branch: 'my-branch', project: 'p', createdAt: '2026-01-01T00:00:00Z' });
  });

  it('M4: outside a git repo there is no repo and no branch, createdAt is still set, and nothing throws', async () => {
    const plain = join(dir, 'plain');
    mkdirSync(plain);
    expect((await fillMeta(roundOf(), plain, NOW)).meta).toEqual({ createdAt: NOW });
    expect((await fillMeta(roundOf(), join(dir, 'does-not-exist'), NOW)).meta).toEqual({ createdAt: NOW });
  });

  it('M5: a detached head has no branch', async () => {
    const root = repo();
    git(root, 'checkout', '-q', '--detach');
    expect((await fillMeta(roundOf(), root, NOW)).meta).toEqual({ repo: 'acme', createdAt: NOW });
  });

  it('M6: the round it was given is not changed', async () => {
    const round = roundOf();
    await fillMeta(round, repo(), NOW);
    expect('meta' in round).toBe(false);
  });
});
