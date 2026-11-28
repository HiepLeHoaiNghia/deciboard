// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { desktopNotifier } from '../registry/notify';
import { isHeadless, openUrl } from './open-url';

const root = join(import.meta.dirname, '../..');
const read = (relative: string) => readFileSync(join(root, relative), 'utf8');
const filesIn = (dir: string, ext: RegExp) => readdirSync(join(root, dir)).filter((name) => ext.test(name) && !name.endsWith('.spec.ts')).map((name) => `${dir}/${name}`);

describe('headless mode: nothing opens on the person’s screen', () => {
  const calls = () => {
    const seen: Array<[string, string[]]> = [];
    return { seen, run: (command: string, args: string[]) => void seen.push([command, args]) };
  };

  it('H1: without the switch, the address is opened with the command of the system', () => {
    const c = calls();
    expect(openUrl('http://127.0.0.1:1/', { env: {}, platform: 'darwin', run: c.run })).toBe(true);
    expect(c.seen).toEqual([['open', ['http://127.0.0.1:1/']]]);
    const w = calls();
    openUrl('http://x/', { env: {}, platform: 'win32', run: w.run });
    expect(w.seen[0][0]).toBe('cmd');
    const l = calls();
    openUrl('http://x/', { env: {}, platform: 'linux', run: l.run });
    expect(l.seen[0][0]).toBe('xdg-open');
  });

  it('H2: with DECIBOARD_HEADLESS set to 1 or true, nothing is run and it says so', () => {
    for (const value of ['1', 'true']) {
      const c = calls();
      expect(isHeadless({ DECIBOARD_HEADLESS: value })).toBe(true);
      expect(openUrl('http://x/', { env: { DECIBOARD_HEADLESS: value }, platform: 'darwin', run: c.run })).toBe(false);
      expect(c.seen).toEqual([]);
    }
    expect(isHeadless({ DECIBOARD_HEADLESS: '0' })).toBe(false);
    expect(isHeadless({})).toBe(false);
  });

  it('H3: the desktop notification obeys the same switch', () => {
    const c = calls();
    desktopNotifier('darwin', c.run, { DECIBOARD_HEADLESS: '1' })('Round');
    expect(c.seen).toEqual([]);
    desktopNotifier('darwin', c.run, {})('Round');
    expect(c.seen).toHaveLength(1);
  });

  it('H4: every browser a script or the harness launches is headless', () => {
    const files = [...filesIn('e2e', /\.mjs$/), ...filesIn('src/eval', /\.ts$/), ...filesIn('eval', /\.mjs$/)];
    const launches = files.flatMap((file) => [...read(file).matchAll(/\.launch\(([^)]*)\)/g)].map((match) => ({ file, args: match[1] })));
    expect(launches.length).toBeGreaterThan(5);
    for (const { file, args } of launches) expect(args, `${file}: .launch(${args})`).toMatch(/headless:\s*true/);
  });

  it('H5: the smoke tests and the measurement harness switch headless on for what they start', () => {
    expect(read('e2e/e2e-kit.mjs')).toMatch(/DECIBOARD_HEADLESS/);
    expect(read('src/eval/runner.ts')).toMatch(/DECIBOARD_HEADLESS/);
  });

  it('H6: only open-url.ts and the notifier know the commands that open a window', () => {
    const offenders = ['src/cli/main.ts', 'src/mcp/server.ts', 'src/host/server.ts', 'src/cli/run.ts', 'src/cli/ask.ts'].filter((file) => /xdg-open|'osascript'|\['open'/.test(read(file)));
    expect(offenders).toEqual([]);
  });

  it('H7: the unit tests themselves run with the switch on', () => {
    expect(process.env.DECIBOARD_HEADLESS).toBe('1');
  });
});
