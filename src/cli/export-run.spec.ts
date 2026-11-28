// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { fixtureAnswers, fixtureComplete, fixtureRound } from '../export/fixtures';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { createHistory, type History } from '../history/history';

import type { Io } from './io';
import { run } from './run';

describe('deciboard export through run()', () => {
  let dir: string;
  let roundPath: string;
  let history: History;
  const env = (extra: Partial<Io> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (text) => void out.push(text), err: (text) => void err.push(text), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, history, ...extra };
    return { io, out, err };
  };
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-export-run-'));
    roundPath = join(dir, 'pick.round.json');
    writeFileSync(roundPath, JSON.stringify(fixtureRound));
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(fixtureRound, fixtureAnswers, '2026-11-10T09:05:00.000Z'));
    history = createHistory(join(dir, 'home'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('C1: a round file and its answers file give the Markdown record on stdout, with the Incomplete banner', async () => {
    const o = env();
    expect((await run(['export', roundPath, '--format', 'md'], o.io)).code).toBe(0);
    const text = o.out.join('');
    expect(text.startsWith('# Pick the platform')).toBe(true);
    expect(text).toContain('Incomplete');
    expect(text).toContain('Ops already runs the pager');
    expect(text).toContain('(chosen)');
  });

  it('C1: html gives a whole document', async () => {
    const o = env();
    expect((await run(['export', roundPath, '--format', 'html'], o.io)).code).toBe(0);
    expect(o.out.join('').startsWith('<!doctype html>')).toBe(true);
  });

  it('C1: --section keeps only that group', async () => {
    const o = env();
    await run(['export', roundPath, '--format', 'md', '--section', 'app'], o.io);
    expect(o.out.join('')).toContain('### Q-3');
    expect(o.out.join('')).not.toContain('### Q-1');
  });

  it('C1: -o writes the file, says where, and prints no document', async () => {
    const target = join(dir, 'out.md');
    const o = env();
    expect((await run(['export', roundPath, '--format', 'md', '-o', target], o.io)).code).toBe(0);
    expect(readFileSync(target, 'utf8')).toContain('# Pick the platform');
    expect(o.out.join('')).toContain(target);
    expect(o.out.join('')).not.toContain('### Q-1');
  });

  it('C1: without an answers file every item is not answered, and the record says Incomplete', async () => {
    const other = join(dir, 'fresh.round.json');
    writeFileSync(other, JSON.stringify(fixtureRound));
    const o = env();
    expect((await run(['export', other, '--format', 'md'], o.io)).code).toBe(0);
    expect(o.out.join('')).toMatch(/0 of 3 answered/);
    expect(o.out.join('')).toContain('Incomplete');
  });

  it('C1: an id of the history gives the record of that revision', async () => {
    const complete = answersFileOf(fixtureRound, fixtureComplete, '2026-11-10T09:10:00.000Z');
    history.recordAnswered({ round: fixtureRound, file: complete, project: 'alpha', now: '2026-11-10T09:10:00.000Z' });
    const o = env();
    expect((await run(['export', 'alpha/2026-11-10-export-fixture', '--format', 'md'], o.io)).code).toBe(0);
    expect(o.out.join('')).not.toContain('Incomplete');
    expect(o.out.join('')).toContain('Yak');
    const missing = env();
    expect((await run(['export', 'alpha/none', '--format', 'md'], missing.io)).code).toBe(1);
    expect(missing.err.join('')).toContain('alpha/none');
    const revision = env();
    expect((await run(['export', 'alpha/2026-11-10-export-fixture', '--format', 'md', '--revision', '4'], revision.io)).code).toBe(1);
    expect(revision.err.join('')).toMatch(/revision 4/);
  });

  it('C1: a group that is not in the round exits 1 and names the groups there are; a file that is not a round exits 1 with what to fix', async () => {
    const section = env();
    expect((await run(['export', roundPath, '--format', 'md', '--section', 'nope'], section.io)).code).toBe(1);
    expect(section.err.join('')).toMatch(/infra, app/);
    const broken = join(dir, 'broken.round.json');
    writeFileSync(broken, '{"id":"x"}');
    const bad = env();
    expect((await run(['export', broken, '--format', 'md'], bad.io)).code).toBe(1);
    expect(bad.err.join('').length).toBeGreaterThan(0);
  });
});
