// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';

import { answersFileOf, changedOfFile, fingerprintsOfFile, lifecycleOfFile, trailOfFile } from './answers-file';

const at = '2026-11-10T09:00:00.000Z';
const round = roundOf([item('I-1'), item('I-2')]);
const both = { 'I-1': { answer: 'a', note: '', timestamp: at }, 'I-2': { answer: 'b', note: '', timestamp: at } };
const print = { question: 'q1', options: 'o1', diagram: 'd1' };

describe('the answers file and the audit trail', () => {
  it('F1: a file with none of it has a life of open or answered and none of the other fields', () => {
    const open = answersFileOf(round, { 'I-1': both['I-1'] }, at);
    expect(open.lifecycle).toBe('open');
    for (const key of ['history', 'changed', 'fingerprints']) expect(key in open, key).toBe(false);
    expect(answersFileOf(round, both, at).lifecycle).toBe('answered');
  });

  it('F1: the life that is given is the one written', () => {
    expect(answersFileOf(round, { 'I-1': both['I-1'] }, at, { lifecycle: 'reopened' }).lifecycle).toBe('reopened');
  });

  it('F1: the trail, the changed items and the fingerprints are written and read back', () => {
    const file = answersFileOf(round, both, at, {
      history: [{ item: 'I-1', from: 'b', to: 'a', at }],
      changed: [{ item: 'I-2', parts: ['question', 'diagram'] }],
      fingerprints: { 'I-1': print, 'I-2': print },
      lifecycle: 'answered'
    });
    const parsed = JSON.parse(JSON.stringify(file));
    expect(trailOfFile(round, parsed)).toEqual([{ item: 'I-1', from: 'b', to: 'a', at }]);
    expect(changedOfFile(round, parsed)).toEqual([{ item: 'I-2', parts: ['question', 'diagram'] }]);
    expect(fingerprintsOfFile(round, parsed)).toEqual({ 'I-1': print, 'I-2': print });
    expect(lifecycleOfFile(round, parsed)).toBe('answered');
  });

  it('F1: an item that is changed and waiting makes the round in-progress; a request to revise says revision-requested over it', () => {
    const waiting = answersFileOf(round, both, at, { changed: [{ item: 'I-2', parts: ['question'] }] });
    expect(waiting.status).toBe('in-progress');
    const asked = answersFileOf(round, both, at, {
      changed: [{ item: 'I-2', parts: ['question'] }],
      feedback: [{ item: 'I-1', kind: 'revision', reasons: [], note: '', timestamp: at }]
    });
    expect(asked.status).toBe('revision-requested');
  });

  it('F1: what is not about this round, or not well formed, is left out when read', () => {
    const file = {
      round: 'another',
      history: [{ item: 'I-1', from: 'b', to: 'a', at }],
      changed: [{ item: 'I-1', parts: ['question'] }]
    };
    expect(trailOfFile(round, file)).toEqual([]);
    expect(changedOfFile(round, file)).toEqual([]);
    const messy = {
      round: round.id,
      history: [{ item: 'I-1', from: 'b', to: 'a', at }, { item: 'ghost', from: 'x', to: 'y', at }, { item: 'I-2', from: 3, to: 'y', at }, 'junk', { item: 'I-2', from: 'b', to: null, at }],
      changed: [{ item: 'I-1', parts: ['question', 'nonsense'] }, { item: 'ghost', parts: ['question'] }, { item: 'I-2', parts: [] }, 4]
    };
    expect(trailOfFile(round, messy)).toEqual([{ item: 'I-1', from: 'b', to: 'a', at }, { item: 'I-2', from: 'b', to: null, at }]);
    expect(changedOfFile(round, messy)).toEqual([{ item: 'I-1', parts: ['question'] }]);
    expect(lifecycleOfFile(round, { round: round.id, lifecycle: 'bogus' })).toBeUndefined();
  });
});
