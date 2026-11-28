// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, roundOf } from '../core/lint-test-rounds';
import type { Round } from '../core/round-types';

import { createHistory, type History } from './history';

const at = '2026-11-10T09:00:00.000Z';
const round: Round = roundOf([item('I-1'), item('I-2')]);
const answer = (value: string, note = '') => ({ answer: value, note, timestamp: at });
const both = (first = 'a', second = 'b', note = '') => answersFileOf(round, { 'I-1': answer(first, note), 'I-2': answer(second) }, at);
const bytes = (path: string) => readFileSync(path, 'utf8');

describe('the history of closed decisions', () => {
  let home: string;
  let history: History;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'deciboard-history-'));
    history = createHistory(home);
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  it('H1: an answered round makes exactly one record, with the round, the answers and a meta file', () => {
    const result = history.recordAnswered({ round, file: both(), project: 'acme', now: at });
    expect(result).toEqual({ wrote: true, id: 'acme/2026-11-10-lint-fixture', revision: 1 });
    const dir = join(home, 'history', 'acme', '2026-11-10-lint-fixture');
    expect(readdirSync(dir).sort()).toEqual(['answers.json', 'meta.json', 'round.json']);
    expect(JSON.parse(bytes(join(dir, 'round.json'))).id).toBe('lint-fixture');
    expect(JSON.parse(bytes(join(dir, 'answers.json'))).status).toBe('answered');
    const meta = JSON.parse(bytes(join(dir, 'meta.json')));
    expect(meta).toMatchObject({ id: 'acme/2026-11-10-lint-fixture', project: 'acme', roundId: 'lint-fixture', title: 'Lint fixture', revision: 1, answeredAt: at });
  });

  it('H1: saving the same answers again writes nothing more', () => {
    history.recordAnswered({ round, file: both(), project: 'acme', now: at });
    const again = history.recordAnswered({ round, file: both(), project: 'acme', now: '2026-11-10T09:30:00.000Z' });
    expect(again).toEqual({ wrote: false, reason: 'unchanged' });
    expect(history.list()).toHaveLength(1);
    expect(history.list()[0].revisions).toBe(1);
  });

  it('H2: a changed answer is a new revision in r2/; the first revision is not touched, byte for byte', () => {
    history.recordAnswered({ round, file: both(), project: 'acme', now: at });
    const dir = join(home, 'history', 'acme', '2026-11-10-lint-fixture');
    const before = ['round.json', 'answers.json', 'meta.json'].map((name) => bytes(join(dir, name)));
    const second = history.recordAnswered({ round, file: both('b', 'b'), project: 'acme', now: '2026-11-12T10:00:00.000Z' });
    expect(second).toEqual({ wrote: true, id: 'acme/2026-11-10-lint-fixture', revision: 2 });
    expect(['round.json', 'answers.json', 'meta.json'].map((name) => bytes(join(dir, name)))).toEqual(before);
    expect(readdirSync(join(dir, 'r2')).sort()).toEqual(['answers.json', 'meta.json', 'round.json']);
    expect(JSON.parse(bytes(join(dir, 'r2', 'meta.json'))).revision).toBe(2);
    const third = history.recordAnswered({ round, file: both('b', 'b', 'with a note'), project: 'acme', now: '2026-11-13T10:00:00.000Z' });
    expect(third).toMatchObject({ wrote: true, revision: 3 });
    expect(history.list()[0].revisions).toBe(3);
  });

  it('H3: a round that is not answered writes nothing, and does not even make the folder', () => {
    const partial = answersFileOf(round, { 'I-1': answer('a') }, at);
    expect(history.recordAnswered({ round, file: partial, project: 'acme', now: at })).toEqual({ wrote: false, reason: 'not-answered' });
    const needsNote = roundOf([item('N-1', { options: [{ value: 'a', label: 'A', needsNote: true }, { value: 'b', label: 'B' }] })]);
    const noNote = answersFileOf(needsNote, { 'N-1': answer('a') }, at);
    expect(noNote.status).toBe('in-progress');
    expect(history.recordAnswered({ round: needsNote, file: noNote, project: 'acme', now: at }).wrote).toBe(false);
    const asked = answersFileOf(round, { 'I-1': answer('a'), 'I-2': answer('b') }, at, {
      feedback: [{ item: 'I-1', kind: 'revision', reasons: [], note: '', timestamp: at, itemHash: 'x' }]
    });
    expect(asked.status).toBe('revision-requested');
    expect(history.recordAnswered({ round, file: asked, project: 'acme', now: at }).wrote).toBe(false);
    expect(existsSync(join(home, 'history'))).toBe(false);
  });

  it('H5: the list is newest first, and can be cut by project and by date', () => {
    const other = { ...roundOf([item('X-1')]), id: 'other', title: 'Other' };
    history.recordAnswered({ round, file: both(), project: 'alpha', now: '2026-11-01T09:00:00.000Z' });
    history.recordAnswered({ round: other, file: answersFileOf(other, { 'X-1': answer('a') }, at), project: 'beta', now: '2026-11-08T09:00:00.000Z' });
    expect(history.list().map((record) => record.id)).toEqual(['beta/2026-11-08-other', 'alpha/2026-11-01-lint-fixture']);
    expect(history.list({ project: 'alpha' }).map((record) => record.project)).toEqual(['alpha']);
    expect(history.list({ since: '2026-11-05' }).map((record) => record.id)).toEqual(['beta/2026-11-08-other']);
    expect(history.list({ since: '2026-11-01' })).toHaveLength(2);
    expect(history.list({ project: 'nobody' })).toEqual([]);
    expect(history.list()[0]).toMatchObject({ title: 'Other', roundId: 'other', date: '2026-11-08', revisions: 1, project: 'beta' });
  });

  it('H5: show gives the round and the answers of a revision, the latest unless one is asked for', () => {
    history.recordAnswered({ round, file: both(), project: 'alpha', now: at });
    history.recordAnswered({ round, file: both('b', 'a'), project: 'alpha', now: '2026-11-11T09:00:00.000Z' });
    const id = 'alpha/2026-11-10-lint-fixture';
    expect(history.show(id)?.revision).toBe(2);
    expect(history.show(id)?.answers.answers.find((entry) => entry.item === 'I-1')?.answer).toBe('b');
    expect(history.show(id, 1)?.answers.answers.find((entry) => entry.item === 'I-1')?.answer).toBe('a');
    expect(history.show(id, 1)?.round.id).toBe('lint-fixture');
    expect(history.show(id, 9)).toBeUndefined();
    expect(history.show('alpha/none')).toBeUndefined();
    expect(history.show('../../etc/passwd')).toBeUndefined();
  });

  it('H6: a project name that could leave the folder becomes a safe name inside it', () => {
    for (const [at2, project] of ['../escape', 'a/b', '..', '', '  '].entries()) {
      const result = history.recordAnswered({ round: { ...round, id: `r-${at2}` }, file: both(), project, now: at });
      expect(result.wrote).toBe(true);
    }
    const names = readdirSync(join(home, 'history'));
    expect(names.every((name) => !name.includes('/') && name !== '..' && name !== '' && name !== '.')).toBe(true);
    expect(names).toContain('unknown');
    expect(existsSync(join(home, 'escape'))).toBe(false);
    expect(readdirSync(home)).toEqual(['history']);
  });

  it('H7: a record is made whole or not at all: a failure leaves no half record behind', () => {
    // a file where the project folder should be makes the write fail
    writeFileSync(join(home, 'history'), 'not a folder');
    expect(() => history.recordAnswered({ round, file: both(), project: 'alpha', now: at })).toThrow();
    rmSync(join(home, 'history'));
    expect(history.recordAnswered({ round, file: both(), project: 'alpha', now: at }).wrote).toBe(true);
    const names = readdirSync(join(home, 'history', 'alpha'));
    expect(names).toEqual(['2026-11-10-lint-fixture']);
    expect(names.some((name) => name.includes('.tmp'))).toBe(false);
  });

  it('H8: the same id with another title is another record; the same day gets a suffix', () => {
    history.recordAnswered({ round, file: both(), project: 'alpha', now: at });
    const renamed = { ...round, title: 'A different round' };
    const result = history.recordAnswered({ round: renamed, file: answersFileOf(renamed, { 'I-1': answer('a'), 'I-2': answer('b') }, at), project: 'alpha', now: at });
    expect(result).toMatchObject({ wrote: true, id: 'alpha/2026-11-10-lint-fixture-2', revision: 1 });
    expect(history.list()).toHaveLength(2);
  });

  it('P1: it names the records older than a number of days and removes only those asked for', () => {
    history.recordAnswered({ round, file: both(), project: 'alpha', now: '2026-08-01T09:00:00.000Z' });
    const young = { ...round, id: 'young', title: 'Young' };
    history.recordAnswered({ round: young, file: answersFileOf(young, { 'I-1': answer('a'), 'I-2': answer('b') }, at), project: 'alpha', now: '2026-11-09T09:00:00.000Z' });
    const now = Date.parse('2026-11-10T12:00:00.000Z');
    const old = history.olderThan(90 * 86_400_000, now);
    expect(old.map((record) => record.id)).toEqual(['alpha/2026-08-01-lint-fixture']);
    expect(history.remove(old.map((record) => record.id))).toEqual(['alpha/2026-08-01-lint-fixture']);
    expect(history.list().map((record) => record.id)).toEqual(['alpha/2026-11-09-young']);
    expect(history.remove(['../..', 'alpha/../../x', 'alpha'])).toEqual([]);
    expect(readdirSync(home)).toEqual(['history']);
  });
});
