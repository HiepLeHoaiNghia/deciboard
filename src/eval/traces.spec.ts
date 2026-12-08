// @vitest-environment node
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { discoverTraces } from './traces';

// The eval harness drives agents in a POSIX sandbox (find, lsof, bwrap): it is for Linux and macOS, so these specs do not run on Windows.
describe.skipIf(process.platform === 'win32')('traces of the product in the home folder', () => {
  let home: string;
  beforeEach(() => {
    home = realpathSync(mkdtempSync(join(tmpdir(), 'eval-home-')));
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const touch = (path: string) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, 'x');
  };

  it('T1: a skill, a rule file, a link in a bin folder and a cache named after the product are all found', async () => {
    mkdirSync(join(home, '.claude/skills/deciboard'), { recursive: true });
    touch(join(home, '.claude/skills/deciboard/SKILL.md'));
    touch(join(home, '.cursor/rules/deciboard.mdc'));
    mkdirSync(join(home, '.local/bin'), { recursive: true });
    symlinkSync('/nonexistent/cli.mjs', join(home, '.local/bin/deciboard'));
    mkdirSync(join(home, 'Library/Caches/x/mcp-logs-deciboard'), { recursive: true });
    const found = await discoverTraces(home, []);
    expect(found).toEqual(
      [join(home, '.claude/skills/deciboard'), join(home, '.cursor/rules/deciboard.mdc'), join(home, '.local/bin/deciboard'), join(home, 'Library/Caches/x/mcp-logs-deciboard')].sort()
    );
  });

  it('T2: installed packages and folders already denied are not listed, and names are matched in any case', async () => {
    mkdirSync(join(home, 'project/node_modules/deciboard'), { recursive: true });
    mkdirSync(join(home, 'denied/inner/Deciboard-notes'), { recursive: true });
    mkdirSync(join(home, '.omp/agent/skills/DeciBoard'), { recursive: true });
    const found = await discoverTraces(home, [join(home, 'denied')]);
    expect(found).toEqual([join(home, '.omp/agent/skills/DeciBoard')]);
  });

  it('T3: a home folder without any trace gives an empty list, and a missing home gives an empty list too', async () => {
    touch(join(home, 'notes.txt'));
    expect(await discoverTraces(home, [])).toEqual([]);
    expect(await discoverTraces(join(home, 'nowhere'), [])).toEqual([]);
  });
});
