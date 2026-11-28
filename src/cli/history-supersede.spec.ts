// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, roundOf } from '../core/lint-test-rounds';
import { createHistory } from '../history/history';

import type { Io } from './io';
import { run } from './run';

describe('history lists a superseded record', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-history-supersede-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('H7: the old one is marked superseded by the new one, and the new one says what it supersedes', async () => {
    const history = createHistory(join(dir, 'home'));
    const at = '2026-11-10T09:00:00.000Z';
    for (const [id, extra, now] of [['r3', {}, '2026-11-01T09:00:00.000Z'], ['r4', { meta: { supersedes: 'r3' } }, '2026-11-09T09:00:00.000Z']] as const) {
      const round = { ...roundOf([item('I-1')]), id, title: `Round ${id}`, ...extra };
      history.recordAnswered({ round, file: answersFileOf(round, { 'I-1': { answer: 'a', note: '', timestamp: at } }, at), project: 'alpha', now });
    }
    const out: string[] = [];
    const io: Io = { out: (text) => void out.push(text), err: () => undefined, assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, history };
    expect((await run(['history'], io)).code).toBe(0);
    const lines = out.join('').trim().split('\n');
    expect(lines[0]).toContain('alpha/2026-11-09-r4');
    expect(lines[0]).toContain('supersedes r3');
    expect(lines[1]).toContain('alpha/2026-11-01-r3');
    expect(lines[1]).toContain('superseded by alpha/2026-11-09-r4');
  });
});
