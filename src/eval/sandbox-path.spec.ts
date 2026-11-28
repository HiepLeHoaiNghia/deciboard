// @vitest-environment node
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createSandboxDir } from './sandbox';

describe('the sandbox path', () => {
  it('S8: a sandbox made under a base reached through a symlink is given by its real path', () => {
    const real = mkdtempSync(join(tmpdir(), 'eval-real-'));
    const linked = join(mkdtempSync(join(tmpdir(), 'eval-link-')), 'base');
    symlinkSync(real, linked);
    mkdirSync(join(real, 'keep'));
    const dir = createSandboxDir(linked);
    expect(dir.startsWith(realpathSync(real))).toBe(true);
    expect(dir).toBe(realpathSync(dir));
  });
});
