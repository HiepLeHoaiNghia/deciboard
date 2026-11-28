// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';
import { createHistory } from '../history/history';

import { answersPathOf } from './answers-io';
import { startHost } from './server';

const at = '2026-11-10T09:00:00.000Z';
const round = { ...roundOf([item('I-1'), item('I-2')]), meta: { project: 'acme' } };

describe('the host and the history', () => {
  let dir: string;
  let roundPath: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-history-host-'));
    roundPath = join(dir, 'r.round.json');
    writeFileSync(roundPath, JSON.stringify(round));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const post = async (url: string, answers: Record<string, string>, submit = false) =>
    fetch(`${url}answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answers: Object.fromEntries(Object.entries(answers).map(([id, value]) => [id, { answer: value, note: '', timestamp: at }])), ...(submit ? { submit: true } : {}) })
    });

  it('S1: the answer that completes the round is kept in the history of its project; the ones before it are not', async () => {
    const home = join(dir, 'home');
    const host = await startHost({ roundPath, port: 0, assets: { boardDir: dir, pageScript: null }, now: () => at, history: createHistory(home) });
    try {
      expect((await post(host.url, { 'I-1': 'a' })).status).toBe(200);
      expect(existsSync(join(home, 'history'))).toBe(false);
      // every item chosen but not submitted is a draft: nothing goes to the history yet (#53)
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'b' })).status).toBe(200);
      expect(existsSync(join(home, 'history'))).toBe(false);
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'b' }, true)).status).toBe(200);
      const dir1 = join(home, 'history', 'acme', '2026-11-10-lint-fixture');
      expect(readdirSync(dir1).sort()).toEqual(['answers.json', 'meta.json', 'round.json']);
      expect(JSON.parse(readFileSync(join(dir1, 'answers.json'), 'utf8')).status).toBe('answered');
      await post(host.url, { 'I-1': 'a', 'I-2': 'b' }, true);
      expect(readdirSync(join(home, 'history', 'acme'))).toEqual(['2026-11-10-lint-fixture']);
      expect(existsSync(join(dir1, 'r2'))).toBe(false);
      await post(host.url, { 'I-1': 'b', 'I-2': 'b' }, true);
      expect(readdirSync(join(dir1, 'r2')).sort()).toEqual(['answers.json', 'meta.json', 'round.json']);
    } finally {
      await host.close();
    }
  });

  it('S1: without a history nothing is written anywhere but the answers file (a test run never touches the user home)', async () => {
    const host = await startHost({ roundPath, port: 0, assets: { boardDir: dir, pageScript: null }, now: () => at });
    try {
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'b' })).status).toBe(200);
      expect(readdirSync(dir).sort()).toEqual(['r.round.answers.json', 'r.round.json']);
    } finally {
      await host.close();
    }
  });

  it('S2: when the history cannot be written the answers are still saved and the answer is 200', async () => {
    const home = join(dir, 'home');
    mkdirSync(home);
    writeFileSync(join(home, 'history'), 'a file where the folder should be');
    const host = await startHost({ roundPath, port: 0, assets: { boardDir: dir, pageScript: null }, now: () => at, history: createHistory(home) });
    try {
      const reply = await post(host.url, { 'I-1': 'a', 'I-2': 'b' }, true);
      expect(reply.status).toBe(200);
      expect(JSON.parse(readFileSync(answersPathOf(roundPath), 'utf8')).status).toBe('answered');
    } finally {
      await host.close();
    }
  });
});
