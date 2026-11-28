// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';
import { RULES } from '../core/round-lint';
import { parseArgs } from './args';
import type { Io } from './io';
import { run } from './run';

describe('deciboard validate with the quality rules', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-validate-lint-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const write = (name: string, round: unknown) => {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(round));
    return path;
  };
  const env = () => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined };
    return { io, text: () => out.join('') + err.join('') };
  };
  const clean = () => write('clean.json', roundOf());
  const wordy = () => write('wordy.json', roundOf([item('I-1', { why: 'x'.repeat(700) })]));

  it('V1: a valid round with a warning says it is valid, then lists the warning with its fix, and exits 0', async () => {
    const o = env();
    const result = await run(['validate', wordy()], o.io);
    expect(result.code).toBe(0);
    expect(o.text()).toMatch(/is valid/);
    expect(o.text()).toMatch(/warning \[why-too-long\] items\[0\]\.why/);
    expect(o.text()).toMatch(/Fix:/);
  });

  it('V2: without --strict a warning changes nothing but the extra lines', async () => {
    const a = env();
    const b = env();
    expect((await run(['validate', clean()], a.io)).code).toBe((await run(['validate', wordy()], b.io)).code);
    expect(a.text()).not.toMatch(/warning/);
  });

  it('V3: --strict turns a warning into exit 1, and a clean round stays at 0', async () => {
    const dirty = env();
    expect((await run(['validate', wordy(), '--strict'], dirty.io)).code).toBe(1);
    expect(dirty.text()).toMatch(/why-too-long/);
    expect((await run(['validate', clean(), '--strict'], env().io)).code).toBe(0);
  });

  it('Y3: a summary over 160 and a why over 600 give two warnings and exit 0; a round within the limits gives none', async () => {
    const o = env();
    const path = write('long.json', roundOf([item('I-1', { summary: 'x'.repeat(200), why: 'y'.repeat(977) })]));
    expect((await run(['validate', path], o.io)).code).toBe(0);
    expect(o.text()).toMatch(/warning \[summary-too-long\] items\[0\]\.summary/);
    expect(o.text()).toMatch(/warning \[why-too-long\] items\[0\]\.why/);
    expect(o.text()).toMatch(/Fix:/);
    const quiet = env();
    const ok = write('short.json', roundOf([item('I-1', { summary: 'Short.', why: 'Also short.' })]));
    expect((await run(['validate', ok, '--strict'], quiet.io)).code).toBe(0);
    expect(quiet.text()).not.toMatch(/warning \[/);
  });

  it('V4: --list-rules names every rule with its level and condition, needs no file, and exits 0', async () => {
    const o = env();
    expect((await run(['validate', '--list-rules'], o.io)).code).toBe(0);
    for (const rule of RULES) {
      expect(o.text()).toContain(rule.id);
      expect(o.text()).toContain(rule.describe);
    }
    expect(o.text()).toMatch(/warning/);
  });

  it('V5: --list-rules next to a round file is accepted', async () => {
    expect((await run(['validate', clean(), '--list-rules'], env().io)).code).toBe(0);
  });

  it('V6: a round that fails the schema is reported as before, with no quality section', async () => {
    const o = env();
    const result = await run(['validate', write('bad.json', { id: 'bad', title: 'No items' })], o.io);
    expect(result.code).toBe(1);
    expect(o.text()).not.toMatch(/warning \[/);
  });

  it('V7: wrong arguments are refused with the usage line', () => {
    for (const argv of [['validate'], ['validate', 'a.json', 'b.json'], ['validate', '--bogus', 'a.json'], ['validate', '--strict']]) {
      const parsed = parseArgs(argv);
      expect(parsed.kind, argv.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message).toMatch(/Usage: deciboard validate/);
    }
    expect(parseArgs(['validate', '--list-rules'])).toMatchObject({ kind: 'validate', listRules: true });
    expect(parseArgs(['validate', 'a.json', '--strict'])).toMatchObject({ kind: 'validate', round: 'a.json', strict: true, listRules: false });
  });
});
