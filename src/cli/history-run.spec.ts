// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, option, roundOf } from '../core/lint-test-rounds';
import { createHistory, type History } from '../history/history';

import type { Io } from './io';
import { run } from './run';

const at = '2026-11-10T09:00:00.000Z';
const round = { ...roundOf([item('Q-1', { question: 'Which queue carries the retries?', why: 'Retries must survive a restart.', options: [option('kafka', 'Kafka cluster'), option('sqs', 'Amazon SQS')] })]), title: 'Platform choices' };
const file = answersFileOf(round, { 'Q-1': { answer: 'sqs', note: 'Ops already runs the pager', timestamp: at } }, at);

describe('deciboard history through run()', () => {
  let dir: string;
  let history: History;
  const env = (extra: Partial<Io> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (text) => void out.push(text), err: (text) => void err.push(text), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, history, ...extra };
    return { io, out, err };
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-history-run-'));
    history = createHistory(join(dir, 'home'));
    history.recordAnswered({ round, file, project: 'alpha', now: '2026-08-01T09:00:00.000Z' });
    history.recordAnswered({ round: { ...round, id: 'newer', title: 'Newer round' }, file: { ...file, round: 'newer' }, project: 'beta', now: '2026-11-09T09:00:00.000Z' });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('C1: history lists the records, newest first, with id, date, revisions and title; exit 0', async () => {
    const o = env();
    expect((await run(['history'], o.io)).code).toBe(0);
    const lines = o.out.join('').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('beta/2026-11-09-newer');
    expect(lines[0]).toContain('Newer round');
    expect(lines[1]).toMatch(/alpha\/2026-08-01-lint-fixture\s+2026-08-01\s+1 revision\s+Platform choices/);
  });

  it('C1: it filters, and says so when there is nothing', async () => {
    const filtered = env();
    await run(['history', '--project', 'alpha', '--search', 'amazon sqs'], filtered.io);
    expect(filtered.out.join('')).toContain('alpha/2026-08-01-lint-fixture');
    expect(filtered.out.join('')).not.toContain('beta/');
    const none = env();
    expect((await run(['history', '--search', 'quantum'], none.io)).code).toBe(0);
    expect(none.out.join('')).toMatch(/No decisions found/i);
  });

  it('C1: show prints the decision record: title, project, date, every question with the answer chosen, the note and the reason', async () => {
    const o = env();
    expect((await run(['history', 'show', 'alpha/2026-08-01-lint-fixture'], o.io)).code).toBe(0);
    const text = o.out.join('');
    for (const part of ['Platform choices', 'alpha', '2026-08-01', 'Q-1', 'Which queue carries the retries?', 'Amazon SQS', 'Ops already runs the pager', 'Retries must survive a restart.']) {
      expect(text, part).toContain(part);
    }
  });

  it('C1: show of an id that is not there, or of another revision than exists, exits 1 and says which', async () => {
    const missing = env();
    expect((await run(['history', 'show', 'alpha/nothing'], missing.io)).code).toBe(1);
    expect(missing.err.join('')).toContain('alpha/nothing');
    const revision = env();
    expect((await run(['history', 'show', 'alpha/2026-08-01-lint-fixture', '--revision', '5'], revision.io)).code).toBe(1);
    expect(revision.err.join('')).toMatch(/revision 5/);
  });

  it('P2: purge names what it would delete and asks; no answer means nothing is deleted', async () => {
    const asked: string[] = [];
    const o = env({ confirm: async (question) => (asked.push(question), false) });
    const result = await run(['history', 'purge', '--older-than', '30d'], { ...o.io, now: () => Date.parse('2026-11-10T12:00:00.000Z') });
    expect(result.code).toBe(0);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('alpha/2026-08-01-lint-fixture');
    expect(asked[0]).not.toContain('beta/');
    expect(history.list()).toHaveLength(2);
    expect(o.out.join('')).toMatch(/Nothing deleted/i);
  });

  it('P2: a yes deletes exactly the old record; --yes does the same without asking', async () => {
    const now = () => Date.parse('2026-11-10T12:00:00.000Z');
    const yes = env({ confirm: async () => true });
    expect((await run(['history', 'purge', '--older-than', '30d'], { ...yes.io, now })).code).toBe(0);
    expect(history.list().map((record) => record.id)).toEqual(['beta/2026-11-09-newer']);
    expect(yes.out.join('')).toContain('alpha/2026-08-01-lint-fixture');
    history.recordAnswered({ round, file, project: 'alpha', now: '2026-08-02T09:00:00.000Z' });
    let asked = 0;
    const flag = env({ confirm: async () => (asked += 1, false) });
    await run(['history', 'purge', '--older-than', '30d', '--yes'], { ...flag.io, now });
    expect(asked).toBe(0);
    expect(history.list().map((record) => record.id)).toEqual(['beta/2026-11-09-newer']);
  });

  it('P2: without a terminal to ask and without --yes, purge refuses and deletes nothing', async () => {
    const o = env();
    const result = await run(['history', 'purge', '--older-than', '30d'], { ...o.io, now: () => Date.parse('2026-11-10T12:00:00.000Z') });
    expect(result.code).toBe(2);
    expect(o.err.join('')).toMatch(/--yes/);
    expect(history.list()).toHaveLength(2);
  });

  it('P2: nothing old enough: it says so and does not ask', async () => {
    let asked = 0;
    const o = env({ confirm: async () => (asked += 1, true) });
    const result = await run(['history', 'purge', '--older-than', '900d'], { ...o.io, now: () => Date.parse('2026-11-10T12:00:00.000Z') });
    expect(result.code).toBe(0);
    expect(asked).toBe(0);
    expect(o.out.join('')).toMatch(/Nothing older than 900 days/i);
  });
});
