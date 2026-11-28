// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, roundOf } from '../core/lint-test-rounds';

import { createHistory, type History } from './history';

const at = '2026-11-10T09:00:00.000Z';
const make = (id: string, extra: object = {}) => {
  const round = { ...roundOf([item('I-1')]), id, title: `Round ${id}`, ...extra };
  return { round, file: answersFileOf(round, { 'I-1': { answer: 'a', note: '', timestamp: at } }, at) };
};

describe('superseded records', () => {
  let home: string;
  let history: History;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'deci-supersede-'));
    history = createHistory(home);
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  it('H7: the old record says by which one it was superseded, and the new one which it supersedes', () => {
    const old = make('r3');
    const next = make('r4', { meta: { supersedes: 'r3' } });
    history.recordAnswered({ ...old, project: 'alpha', now: '2026-11-01T09:00:00.000Z' });
    history.recordAnswered({ ...next, project: 'alpha', now: '2026-11-09T09:00:00.000Z' });
    const [newest, oldest] = history.list();
    expect(newest).toMatchObject({ id: 'alpha/2026-11-09-r4', supersedes: 'r3' });
    expect(newest.supersededBy).toBeUndefined();
    expect(oldest).toMatchObject({ id: 'alpha/2026-11-01-r3', supersededBy: 'alpha/2026-11-09-r4' });
  });

  it('H7: a round in another project that names the same id does not supersede it', () => {
    history.recordAnswered({ ...make('r3'), project: 'alpha', now: '2026-11-01T09:00:00.000Z' });
    history.recordAnswered({ ...make('r4', { meta: { supersedes: 'r3' } }), project: 'beta', now: '2026-11-09T09:00:00.000Z' });
    expect(history.list({ project: 'alpha' })[0].supersededBy).toBeUndefined();
  });

  it('H7: a record that nothing replaces has neither field', () => {
    history.recordAnswered({ ...make('r3'), project: 'alpha', now: at });
    const [only] = history.list();
    expect('supersedes' in only || 'supersededBy' in only).toBe(false);
  });

  it('H7: a change after answered is a new revision of the same record (the trail of #18 and the revisions of #13 agree)', () => {
    const { round } = make('r5');
    const changed = answersFileOf(round, { 'I-1': { answer: 'b', note: '', timestamp: at } }, at, { history: [{ item: 'I-1', from: 'a', to: 'b', at }] });
    history.recordAnswered({ ...make('r5'), project: 'alpha', now: at });
    expect(history.recordAnswered({ round, file: changed, project: 'alpha', now: '2026-11-11T09:00:00.000Z' })).toMatchObject({ wrote: true, revision: 2 });
    expect(history.show('alpha/2026-11-10-r5', 2)?.answers.history).toEqual([{ item: 'I-1', from: 'a', to: 'b', at }]);
  });
});
