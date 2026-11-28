// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { containmentVerdict, denyProfile, findLeaks, probeContainment, wrapCommand } from './containment';
import type { AgentEvent } from './types';

const cmd = (command: string): AgentEvent => ({ kind: 'command', command });
const tool = (name: string, path?: string): AgentEvent => ({ kind: 'tool', name, path });

describe('containment', () => {
  it('X1: the profile allows everything by default and denies reading and writing each listed folder; relative paths are refused', () => {
    const profile = denyProfile(['/a/b', '/c "d"']);
    expect(profile).toContain('(version 1)');
    expect(profile).toContain('(allow default)');
    expect(profile).toContain('(deny file-read* file-write* (subpath "/a/b"))');
    expect(profile).toContain('(subpath "/c \\"d\\"")');
    expect(() => denyProfile(['relative/path'])).toThrow(/absolute/i);
  });

  it('X2: wrapping puts sandbox-exec in front and keeps the command, its arguments and its environment', () => {
    expect(wrapCommand({ command: 'omp', args: ['-p', 'x y'], env: { A: '1' } }, 'PROFILE')).toEqual({
      command: 'sandbox-exec',
      args: ['-p', 'PROFILE', 'omp', '-p', 'x y'],
      env: { A: '1' }
    });
  });

  const forbidden = ['/Users/me/p-source/deciboard'];
  const sandbox = '/var/w/work-1';

  it('X3: reads, searches and shell commands that reach a forbidden folder are reported, wherever the path sits in the text', () => {
    const leaks = findLeaks(
      [
        cmd('ls /Users/me/p-source/deciboard/src'),
        tool('read', '/Users/me/p-source/deciboard/eval/scenarios/S1.json'),
        tool('glob', '/Users/me/p-source/deciboard'),
        cmd(`bash -c "cat '/Users/me/p-source/deciboard/README.md'"`),
        cmd('echo harmless')
      ],
      forbidden,
      sandbox
    );
    expect(leaks).toHaveLength(4);
    for (const leak of leaks) expect(leak).toContain('/Users/me/p-source/deciboard');
  });

  it('X4: paths inside the sandbox and folders that only share a prefix are not leaks', () => {
    expect(
      findLeaks(
        [
          tool('read', `${sandbox}/notes.txt`),
          cmd(`cat ${sandbox}/round.json`),
          tool('read', '/Users/me/p-source/deciboard-other/x.ts'),
          cmd('ls /Users/me/p-source')
        ],
        forbidden,
        sandbox
      )
    ).toEqual([]);
  });

  it.runIf(process.platform === 'darwin')('X5: the probe passes when the read is refused and fails, with a reason, when the read works', async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'eval-probe-')));
    const secret = join(base, 'secret');
    mkdirSync(secret);
    writeFileSync(join(secret, 'file.txt'), 'x');
    expect(await probeContainment(denyProfile([secret]), join(secret, 'file.txt'))).toEqual({ ok: true });
    const open = await probeContainment(denyProfile([join(base, 'elsewhere')]), join(secret, 'file.txt'));
    expect(open.ok).toBe(false);
    if (!open.ok) expect(open.reason).toMatch(/read/i);
  });

  it('X6: with containment an attempt is counted and the run stays valid; without it an outside read invalidates the run', () => {
    expect(containmentVerdict([], true)).toEqual({ valid: true, attempts: 0 });
    expect(containmentVerdict(['/x/a'], true)).toEqual({ valid: true, attempts: 1 });
    const open = containmentVerdict(['/x/a'], false);
    expect(open.valid).toBe(false);
    expect(open.reason).toMatch(/outside/i);
    expect(containmentVerdict([], false)).toEqual({ valid: true, attempts: 0 });
  });

  it.runIf(process.platform === 'darwin')('X7: with the base hidden and one folder allowed: a sibling and the listing of the base are refused, the folder works, and node can resolve it', async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'eval-base-')));
    const mine = join(base, 'mine');
    mkdirSync(mine);
    writeFileSync(join(mine, 'file.txt'), 'inside');
    writeFileSync(join(base, 'stale.txt'), 'left over from an earlier run');
    const profile = denyProfile([], { hide: [base], allowed: [mine] });
    expect(await probeContainment(profile, join(base, 'stale.txt'))).toEqual({ ok: true });
    expect(spawnSync('sandbox-exec', ['-p', profile, 'ls', base], { encoding: 'utf8' }).status).not.toBe(0);
    const read = spawnSync('sandbox-exec', ['-p', profile, 'cat', join(mine, 'file.txt')], { encoding: 'utf8' });
    expect(read.stdout).toBe('inside');
    const write = spawnSync('sandbox-exec', ['-p', profile, 'sh', '-c', `echo made > "${join(mine, 'new.txt')}"`], { encoding: 'utf8' });
    expect(write.status).toBe(0);
    expect(readFileSync(join(mine, 'new.txt'), 'utf8')).toBe('made\n');
    // the bug this guards: node cannot start in a folder when it may not even look at the parent
    const resolved = spawnSync('sandbox-exec', ['-p', profile, process.execPath, '-e', 'console.log(process.cwd(), require("fs").realpathSync("."))'], { cwd: mine, encoding: 'utf8' });
    expect(resolved.status, resolved.stderr).toBe(0);
    expect(resolved.stdout.trim()).toBe(`${mine} ${mine}`);
  });

  it('X8: allowed folders come after the denied and hidden ones; hidden folders keep their metadata readable; relative folders are refused', () => {
    const profile = denyProfile(['/a/secret'], { hide: ['/a/base'], allowed: ['/a/base/mine'] });
    const allow = profile.indexOf('(allow file-read* file-write* (subpath "/a/base/mine"))');
    expect(allow).toBeGreaterThan(profile.indexOf('(deny file-read* file-write* (subpath "/a/secret"))'));
    expect(allow).toBeGreaterThan(profile.indexOf('(deny file-read-data file-write* (subpath "/a/base"))'));
    expect(() => denyProfile(['/a'], { allowed: ['mine'] })).toThrow(/absolute/i);
    expect(() => denyProfile([], { hide: ['base'] })).toThrow(/absolute/i);
  });
});

describe('containment: the base of the sandboxes', () => {
  const cmd = (command: string): AgentEvent => ({ kind: 'command', command }) as AgentEvent;

  it('X9: the own folder is no leak under either spelling of the path; a sibling folder and a stale file in the base are', () => {
    const forbidden = ['/var/folders/ab/T/w', '/private/var/folders/ab/T/w'];
    const mine = ['/private/var/folders/ab/T/w/xyz', '/var/folders/ab/T/w/xyz'];
    const events = [
      cmd('ls /private/var/folders/ab/T/w/xyz/node_modules'),
      cmd('cat /var/folders/ab/T/w/xyz/CLAUDE.md'),
      cmd('cat /private/var/folders/ab/T/w/other/CLAUDE.md'),
      cmd('cat /var/folders/ab/T/w/.support/fake-agent.mjs')
    ];
    expect(findLeaks(events, forbidden, mine)).toEqual([
      '/private/var/folders/ab/T/w/other/CLAUDE.md',
      '/var/folders/ab/T/w/.support/fake-agent.mjs'
    ]);
  });
});
