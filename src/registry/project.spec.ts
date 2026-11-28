// @vitest-environment node
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { projectOf } from './project';

describe('the project of a round', () => {
  let base: string;
  beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'deci-project-')));
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it('R8: a round inside a git checkout belongs to the checkout, wherever it lies in it', () => {
    mkdirSync(join(base, 'shop/.git'), { recursive: true });
    mkdirSync(join(base, 'shop/docs/decisions'), { recursive: true });
    expect(projectOf(join(base, 'shop/docs/decisions/api.round.json'))).toEqual({ root: join(base, 'shop'), name: 'shop' });
    expect(projectOf(join(base, 'shop/api.round.json'))).toEqual({ root: join(base, 'shop'), name: 'shop' });
  });

  it('R8: without a checkout the project is the folder that holds the round', () => {
    mkdirSync(join(base, 'scratch/notes'), { recursive: true });
    expect(projectOf(join(base, 'scratch/notes/a.round.json'))).toEqual({ root: join(base, 'scratch/notes'), name: 'notes' });
  });

  it('R8: a worktree, where .git is a file, still counts as a checkout', () => {
    mkdirSync(join(base, 'wt/src'), { recursive: true });
    writeFileSync(join(base, 'wt/.git'), 'gitdir: /somewhere');
    expect(projectOf(join(base, 'wt/src/a.round.json'))).toEqual({ root: join(base, 'wt'), name: 'wt' });
  });

  it('R8: two folders with the same name are two projects, told apart by their root', () => {
    mkdirSync(join(base, 'one/app/.git'), { recursive: true });
    mkdirSync(join(base, 'two/app/.git'), { recursive: true });
    const a = projectOf(join(base, 'one/app/r.json'));
    const b = projectOf(join(base, 'two/app/r.json'));
    expect(a.name).toBe(b.name);
    expect(a.root).not.toBe(b.root);
  });
});
