// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, option, roundOf } from '../core/lint-test-rounds';

import { createHistory, type History } from './history';

const at = '2026-11-10T09:00:00.000Z';

describe('the history search', () => {
  let home: string;
  let history: History;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'deciboard-search-'));
    history = createHistory(home);
    const round = roundOf([
      item('Q-1', { question: 'Which queue carries the retries?', why: 'Retries must survive a restart.', options: [option('kafka', 'Kafka cluster'), option('sqs', 'Amazon SQS')] }),
      item('Q-2', { question: 'Where do sessions live?', options: [option('redis', 'Redis'), option('jwt', 'Stateless tokens')] })
    ]);
    const given = { 'Q-1': { answer: 'sqs', note: 'Ops already runs the pager for it', timestamp: at }, 'Q-2': { answer: 'jwt', note: '', timestamp: at } };
    history.recordAnswered({ round: { ...round, title: 'Platform choices' }, file: answersFileOf(round, given, at), project: 'alpha', now: at });
    const other = roundOf([item('Z-1', { question: 'Name the module?', options: [option('x', 'Xylophone'), option('y', 'Yak')] })]);
    history.recordAnswered({ round: { ...other, id: 'other', title: 'Naming' }, file: answersFileOf(other, { 'Z-1': { answer: 'y', note: '', timestamp: at } }, at), project: 'beta', now: at });
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const found = (search: string) => history.list({ search }).map((record) => record.title);

  it('H4: it finds a phrase that is only in an option label', () => {
    expect(found('stateless tokens')).toEqual(['Platform choices']);
    expect(found('Xylophone')).toEqual(['Naming']);
  });

  it('H4: it finds a phrase that is only in a note', () => {
    expect(found('runs the pager')).toEqual(['Platform choices']);
  });

  it('H4: it finds a phrase in a question, and in a reason (the why of an item)', () => {
    expect(found('carries the retries')).toEqual(['Platform choices']);
    expect(found('survive a restart')).toEqual(['Platform choices']);
  });

  it('H4: it ignores the case of the text and of the phrase, and the spaces around it', () => {
    expect(found('KAFKA CLUSTER')).toEqual(['Platform choices']);
    expect(found('  amazon sqs ')).toEqual(['Platform choices']);
  });

  it('H4: a phrase that is nowhere finds nothing, and an empty one finds everything', () => {
    expect(found('quantum')).toEqual([]);
    expect(found('')).toHaveLength(2);
    expect(found('   ')).toHaveLength(2);
  });

  it('H4: it combines with the project', () => {
    expect(history.list({ search: 'Yak', project: 'alpha' })).toEqual([]);
    expect(history.list({ search: 'Yak', project: 'beta' })).toHaveLength(1);
  });
});
