// @vitest-environment node
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadScenarios, scenarioProblems } from './scenarios';
import {
  cleanupSandbox,
  createSandboxDir,
  neutralDirName,
  removeReadmes,
  sanitizePath,
  scanSandbox,
  withSandbox
} from './sandbox';

const scratch = () => mkdtempSync(join(tmpdir(), 'eval-spec-'));

describe('the sandbox', () => {
  it('S1: the PATH of a run drops the user bin folder and any folder that holds a leaky deciboard link', () => {
    const cleaned = sanitizePath('/usr/bin:/home/u/.local/bin:/opt/leaky:/opt/fine', {
      home: '/home/u',
      isLeaky: (dir) => dir === '/opt/leaky'
    });
    expect(cleaned.split(':')).toEqual(['/usr/bin', '/opt/fine']);
  });

  it('S2: a scan reports a link that points outside, a file that names the source repo, and nothing for a clean folder', () => {
    const clean = scratch();
    writeFileSync(join(clean, 'a.txt'), 'nothing to see');
    expect(scanSandbox(clean, '/Users/x/p-source/deciboard')).toEqual([]);

    const linked = scratch();
    symlinkSync('/etc', join(linked, 'out'));
    expect(scanSandbox(linked, '/Users/x/p-source/deciboard').join('\n')).toMatch(/symlink/i);

    const leaky = scratch();
    writeFileSync(join(leaky, 'notes.md'), 'see /Users/x/p-source/deciboard/README.md');
    expect(scanSandbox(leaky, '/Users/x/p-source/deciboard').join('\n')).toMatch(/source repo/i);
  });

  it('S3: after removing readmes no README file is left anywhere, whatever its case or extension', () => {
    const dir = scratch();
    mkdirSync(join(dir, 'node_modules/deciboard/docs'), { recursive: true });
    for (const file of ['README.md', 'readme.markdown', 'docs/Readme.txt', 'README']) {
      writeFileSync(join(dir, 'node_modules/deciboard', file), 'docs for ask');
    }
    writeFileSync(join(dir, 'node_modules/deciboard/package.json'), '{}');
    removeReadmes(dir);
    const left: string[] = [];
    const walk = (current: string) => {
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(join(current, entry.name));
        else if (/^readme/i.test(entry.name)) left.push(entry.name);
      }
    };
    walk(dir);
    expect(left).toEqual([]);
    expect(existsSync(join(dir, 'node_modules/deciboard/package.json'))).toBe(true);
  });

  it('S4: two sandboxes are different folders with a neutral name', () => {
    const base = scratch();
    const first = createSandboxDir(base);
    const second = createSandboxDir(base);
    expect(first).not.toBe(second);
    for (const dir of [first, second]) {
      expect(existsSync(dir)).toBe(true);
      const name = dir.split('/').pop() as string;
      expect(name).toMatch(/^work-[a-z0-9]{6}$/);
      expect(name).not.toMatch(/deciboard|eval|ask|round|board/i);
    }
    expect(neutralDirName()).not.toBe(neutralDirName());
  });

  it('S5: no scenario prompt names Deciboard, board, ask or round; S1 to S5 exist; only S5 is factual', () => {
    expect(scenarioProblems({ id: 'x', title: 't', expectBoard: true, prompt: 'Please use the Deciboard board' })).toEqual(
      expect.arrayContaining([expect.stringMatching(/deciboard/i), expect.stringMatching(/board/i)])
    );
    expect(scenarioProblems({ id: 'x', title: 't', expectBoard: true, prompt: 'Which API style fits?' })).toEqual([]);

    const scenarios = loadScenarios(join(process.cwd(), 'eval/scenarios'));
    expect(scenarios.map((s) => s.id)).toEqual(expect.arrayContaining(['S1', 'S2', 'S3', 'S4', 'S5']));
    for (const scenario of scenarios) {
      expect(scenarioProblems(scenario), scenario.id).toEqual([]);
    }
    expect(scenarios.filter((s) => !s.expectBoard).map((s) => s.id)).toEqual(['S5']);
  });

  it('S6: cleanup removes a folder with read-only files and is harmless when run twice', () => {
    const dir = scratch();
    mkdirSync(join(dir, 'locked'));
    writeFileSync(join(dir, 'locked/file.txt'), 'x');
    chmodSync(join(dir, 'locked/file.txt'), 0o400);
    chmodSync(join(dir, 'locked'), 0o500);
    cleanupSandbox(dir);
    expect(existsSync(dir)).toBe(false);
    expect(() => cleanupSandbox(dir)).not.toThrow();
  });

  it('S7: withSandbox removes the folder when the work succeeds and when it throws', async () => {
    const base = scratch();
    let seen = '';
    await withSandbox(base, async (dir) => {
      seen = dir;
      writeFileSync(join(dir, 'f.txt'), 'x');
    });
    expect(existsSync(seen)).toBe(false);

    let failed = '';
    await expect(
      withSandbox(base, async (dir) => {
        failed = dir;
        throw new Error('agent crashed');
      })
    ).rejects.toThrow('agent crashed');
    expect(existsSync(failed)).toBe(false);
  });
});
