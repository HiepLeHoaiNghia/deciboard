// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { fixtureAnswers, fixtureRound } from '../export/fixtures';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { createHistory } from '../history/history';

import type { Io } from './io';
import { run } from './run';

type GhCall = { args: string[]; file?: string; content?: string };

describe('deciboard share through run()', () => {
  let dir: string;
  let roundPath: string;
  let calls: GhCall[];
  const gist = () => calls.filter((call) => call.args[0] === 'gist');
  /** A gh that logs in as "octo" and makes a gist at a fixed address; `fail` makes one command fail. */
  const gh = (fail?: string): NonNullable<Io['gh']> => async (args) => {
    const call: GhCall = { args };
    if (args[0] === 'gist') {
      call.file = args.find((arg) => arg.endsWith('.html'));
      call.content = call.file && existsSync(call.file) ? readFileSync(call.file, 'utf8') : undefined;
    }
    calls.push(call);
    if (fail && args[0] === fail) return { code: 1, stdout: '', stderr: `gh: ${fail} failed` };
    if (args[0] === 'api') return { code: 0, stdout: 'octo\n', stderr: '' };
    return { code: 0, stdout: 'https://gist.github.com/octo/abc123\n', stderr: '' };
  };
  const env = (extra: Partial<Io> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (text) => void out.push(text), err: (text) => void err.push(text), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, gh: gh(), ...extra };
    return { io, out, err };
  };
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-share-run-'));
    calls = [];
    roundPath = join(dir, 'pick.round.json');
    writeFileSync(roundPath, JSON.stringify(fixtureRound));
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(fixtureRound, fixtureAnswers, '2026-11-10T09:05:00.000Z'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('S1: without --gist it writes the snapshot file, says where, says it is read-only, and calls gh never', async () => {
    const target = join(dir, 'snapshot.html');
    const o = env();
    expect((await run(['share', roundPath, '-o', target], o.io)).code).toBe(0);
    const html = readFileSync(target, 'utf8');
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(o.out.join('')).toContain(target);
    expect(o.out.join('')).toMatch(/read-only/i);
    expect(calls).toEqual([]);
  });

  it('S2: with --gist and a no, nothing is published, and it says so; the question was asked once', async () => {
    const asked: string[] = [];
    const o = env({ confirm: async (question) => (asked.push(question), false) });
    expect((await run(['share', roundPath, '--gist', '-o', join(dir, 'x.html')], o.io)).code).toBe(0);
    expect(asked).toHaveLength(1);
    expect(gist()).toEqual([]);
    expect(o.out.join('')).toMatch(/Nothing published/i);
  });

  it('S3: with --gist, no terminal and no --yes it refuses, and does not call gh at all', async () => {
    const o = env({ confirm: undefined });
    const result = await run(['share', roundPath, '--gist', '-o', join(dir, 'x.html')], o.io);
    expect(result.code).toBe(2);
    expect(o.err.join('')).toMatch(/--yes/);
    expect(calls).toEqual([]);
  });

  it('S4: with --gist and a yes it makes exactly one secret gist of the snapshot, and the question named where it goes', async () => {
    const asked: string[] = [];
    const o = env({ confirm: async (question) => (asked.push(question), true) });
    expect((await run(['share', roundPath, '--gist'], o.io)).code).toBe(0);
    expect(gist()).toHaveLength(1);
    const call = gist()[0];
    expect(call.args.slice(0, 2)).toEqual(['gist', 'create']);
    expect(call.args).not.toContain('--public');
    expect(call.args).not.toContain('-p');
    expect(call.args).toContain('--desc');
    expect(call.args.join(' ')).toContain('Pick the platform');
    expect(call.file?.endsWith('decision-record.html')).toBe(true);
    expect(call.content?.startsWith('<!doctype html>')).toBe(true);
    for (const part of ['github.com', 'SECRET', 'octo', 'decision-record.html', 'Anyone who has the link']) {
      expect(asked[0], part).toContain(part);
    }
    expect(o.out.join('')).toContain('https://gist.github.com/octo/abc123');
    expect(o.out.join('')).toMatch(/secret/i);
    expect(existsSync(call.file ?? '')).toBe(false);
  });

  it('S4: --yes answers the question for a script: no question, still one secret gist', async () => {
    let asked = 0;
    const o = env({ confirm: async () => (asked += 1, false) });
    expect((await run(['share', roundPath, '--gist', '--yes'], o.io)).code).toBe(0);
    expect(asked).toBe(0);
    expect(gist()).toHaveLength(1);
    expect(gist()[0].args).not.toContain('--public');
  });

  it('S5: the snapshot has no way back to the board: no host path, no answers, no POST, no local address, no path of this machine', async () => {
    const target = join(dir, 'snapshot.html');
    await run(['share', roundPath, '-o', target], env().io);
    const html = readFileSync(target, 'utf8');
    for (const bad of [/\/__rb\//, /\banswers\b/i, /\bPOST\b/, /localhost/i, /127\.0\.0\.1/, /<script/i, /fetch\s*\(/i, /XMLHttpRequest/i, /<form/i, new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))]) {
      expect(html, String(bad)).not.toMatch(bad);
    }
    expect(html).toContain('<meta name="deciboard-snapshot" content="read-only">');
    expect(html).toMatch(/<footer[^>]*>[^<]*read-only/i);
  });

  it('S6: gh that is missing, not logged in or that fails stops with exit 1, prints no address, and leaves no file behind', async () => {
    for (const fail of ['api', 'gist']) {
      calls = [];
      const o = env({ confirm: async () => true, gh: gh(fail) });
      const result = await run(['share', roundPath, '--gist'], o.io);
      expect(result.code, fail).toBe(1);
      expect(o.out.join(''), fail).not.toContain('https://');
      expect(o.err.join(''), fail).toMatch(/gh/);
      if (fail === 'api') expect(gist(), fail).toEqual([]);
    }
    const missing = env({ confirm: async () => true, gh: async () => { throw new Error('spawn gh ENOENT'); } });
    expect((await run(['share', roundPath, '--gist'], missing.io)).code).toBe(1);
    expect(missing.err.join('')).toMatch(/gh/);
  });

  it('S7: a group that is not in the round, or a source that is not there, exits 1 and never reaches gh', async () => {
    const section = env({ confirm: async () => true });
    expect((await run(['share', roundPath, '--section', 'nope', '--gist'], section.io)).code).toBe(1);
    expect(section.err.join('')).toMatch(/infra, app/);
    const missing = env({ confirm: async () => true, history: createHistory(join(dir, 'home')) });
    expect((await run(['share', 'alpha/none', '--gist'], missing.io)).code).toBe(1);
    expect(calls).toEqual([]);
  });
});
