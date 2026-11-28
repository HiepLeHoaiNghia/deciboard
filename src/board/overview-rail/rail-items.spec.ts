// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../../core/lint-test-rounds';

import { railItemsOf } from './rail-items';

const round = roundOf([item('I-1', { question: 'Which store?' }), item('I-2', { question: 'Which queue?' }), item('I-3', { question: 'Which cache?' })]);
const at = '2026-11-09T00:00:00.000Z';

describe('railItemsOf', () => {
  it('T1: every item of the round, in the order of the round, with its question as the name', () => {
    expect(railItemsOf(round, {}, {}).map((entry) => [entry.id, entry.title])).toEqual([
      ['I-1', 'Which store?'],
      ['I-2', 'Which queue?'],
      ['I-3', 'Which cache?']
    ]);
  });

  it('T1: unanswered, answered and conflict come from the answers and the conflicts; a conflict wins over answered', () => {
    const answers = { 'I-2': { answer: 'a', note: '', timestamp: at }, 'I-3': { answer: 'b', note: '', timestamp: at } };
    const status = Object.fromEntries(railItemsOf(round, answers, { 'I-3': ['I-2'], 'I-2': ['I-3'] }).map((entry) => [entry.id, entry.status]));
    expect(status).toEqual({ 'I-1': 'unanswered', 'I-2': 'conflict', 'I-3': 'conflict' });
    const calm = Object.fromEntries(railItemsOf(round, answers, {}).map((entry) => [entry.id, entry.status]));
    expect(calm).toEqual({ 'I-1': 'unanswered', 'I-2': 'answered', 'I-3': 'answered' });
  });

  it('T1: the group of each item is carried, so a click can open it', () => {
    expect(railItemsOf(round, {}, {}).every((entry) => entry.group === 'g')).toBe(true);
  });

  it('T2: an item with a revision request is revision, whether it is answered, in conflict or not answered', () => {
    const answers = { 'I-2': { answer: 'a', note: '', timestamp: at } };
    const request = (id: string) => ({ item: id, kind: 'revision' as const, reasons: [], note: '', timestamp: at });
    const status = Object.fromEntries(
      railItemsOf(round, answers, { 'I-2': ['I-3'] }, [request('I-1'), request('I-2')]).map((entry) => [entry.id, entry.status])
    );
    expect(status).toEqual({ 'I-1': 'revision', 'I-2': 'revision', 'I-3': 'unanswered' });
  });
});
