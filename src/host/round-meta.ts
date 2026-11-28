import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { promisify } from 'node:util';

import type { Round } from '../core/round-types';

const run = promisify(execFile);

/** One line of `git` output in `cwd`, or `undefined` when git is missing, `cwd` is not a repository or the command fails. */
async function gitLine(cwd: string, args: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await run('git', args, { cwd, timeout: 3000 });
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The round with `meta.repo` (the folder name of the git root), `meta.branch` (none on a detached head) and `meta.createdAt` filled
 * in where the round does not say them. What the round file says always wins. The file itself is never touched: this is the copy the
 * host serves.
 */
export async function fillMeta(round: Round, cwd: string, now: string): Promise<Round> {
  const [root, branch] = await Promise.all([
    gitLine(cwd, ['rev-parse', '--show-toplevel']),
    gitLine(cwd, ['symbolic-ref', '--short', '-q', 'HEAD'])
  ]);
  const found = {
    ...(root ? { repo: basename(root) } : {}),
    ...(root && branch ? { branch } : {}),
    createdAt: now
  };
  return { ...round, meta: { ...found, ...round.meta } };
}
