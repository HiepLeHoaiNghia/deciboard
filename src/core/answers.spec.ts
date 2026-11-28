import { describe, expect, it } from 'vitest';

import { rounds } from './fixtures/rounds';
import { answerItem, exportOf, labelOf, noteItem, problemsOf, progressOf } from './answers';
import type { Answers } from './round-types';

const round = rounds.find((entry) => entry.id === 'r3');
if (!round) {
  throw new Error('round r3 is missing');
}
const T0 = '2026-10-18T10:00:00.000Z';
const T1 = '2026-10-18T10:05:00.000Z';

const answers = (pairs: Record<string, string>, note: Record<string, string> = {}): Answers =>
  Object.fromEntries(
    Object.entries(pairs).map(([id, value]) => [id, { answer: value, note: note[id] ?? '', timestamp: T0 }])
  );

describe('answerItem and noteItem', () => {
  it('records an answer with its time and keeps the note already typed', () => {
    const first = noteItem({}, 'C-1', 'rounder corners', T0);
    const next = answerItem(first, 'C-1', 'change', T1);
    expect(next['C-1']).toEqual({ answer: 'change', note: 'rounder corners', timestamp: T1 });
  });

  it('a note typed before any choice counts as the answer "none" (no preference), as in the mockup', () => {
    expect(noteItem({}, 'O-1', 'ask me later', T0)['O-1']).toEqual({
      answer: 'none',
      note: 'ask me later',
      timestamp: T0
    });
  });

  it('does not change the object it was given', () => {
    const before = answers({ 'O-1': 'wait' });
    answerItem(before, 'O-2', 'yes', T1);
    expect(Object.keys(before)).toEqual(['O-1']);
  });
});

describe('progressOf', () => {
  it('counts the answered items out of the round', () => {
    expect(progressOf(round, {})).toEqual({ answered: 0, total: 17, text: '0 of 17 answered' });
    expect(progressOf(round, answers({ 'O-1': 'wait', 'C-1': 'approve' })).text).toBe('2 of 17 answered');
  });
});

describe('labelOf', () => {
  it('gives the label of the option, and the no-preference wording for "none"', () => {
    expect(labelOf(round, 'O-2', 'yes')).toBe('Yes, ask first');
    expect(labelOf(round, 'O-2', 'none')).toBe('I have no preference');
  });
});

describe('problemsOf', () => {
  it('finds no problem in a clean set of answers', () => {
    expect(problemsOf(round, answers({ 'C-2': 'approve', 'O-7': 'yes' }))).toEqual([]);
  });

  it('names the pair of two conflicting answers (C-2 reject with O-7 yes)', () => {
    const found = problemsOf(round, answers({ 'C-2': 'reject', 'O-7': 'yes' }));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: 'conflict', items: ['C-2', 'O-7'] });
    expect(found[0].message).toContain('C-2 = reject');
    expect(found[0].message).toContain('O-7 = yes');
    expect(found[0].message).toContain('Change one of them.');
  });

  it('names the second pair (C-8 reject with O-3 yes), and both when both happen', () => {
    const found = problemsOf(round, answers({ 'C-8': 'reject', 'O-3': 'yes', 'C-2': 'reject', 'O-7': 'yes' }));
    expect(found.map((problem) => problem.items)).toEqual([
      ['C-2', 'O-7'],
      ['C-8', 'O-3']
    ]);
  });

  it('is silent while only one side of a rule is answered', () => {
    expect(problemsOf(round, answers({ 'C-8': 'reject', 'O-3': 'no' }))).toEqual([]);
  });

  it('refuses "Approve with a change" without a note and names the item, but accepts a note', () => {
    const empty = problemsOf(round, answers({ 'C-4': 'change' }));
    expect(empty).toHaveLength(1);
    expect(empty[0]).toMatchObject({ kind: 'note', items: ['C-4'] });
    expect(empty[0].message).toContain('C-4');
    expect(problemsOf(round, answers({ 'C-4': 'change' }, { 'C-4': '   ' }))).toHaveLength(1);
    expect(problemsOf(round, answers({ 'C-4': 'change' }, { 'C-4': 'taller rows' }))).toEqual([]);
  });
});

describe('exportOf', () => {
  it('exports round, item, answer, label, note and timestamp of each answer, and the unanswered ids', () => {
    const result = exportOf(round, answers({ 'O-2': 'yes', 'C-1': 'approve' }, { 'O-2': 'before Stop run' }));
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.data.round).toBe('r3');
    expect(result.data.answers).toEqual([
      { round: 'r3', item: 'O-2', answer: 'yes', label: 'Yes, ask first', note: 'before Stop run', timestamp: T0 },
      { round: 'r3', item: 'C-1', answer: 'approve', label: 'Approve', note: '', timestamp: T0 }
    ]);
    expect(result.data.unanswered).toHaveLength(15);
    expect(result.data.unanswered).not.toContain('O-2');
    expect(JSON.parse(result.json)).toEqual(result.data);
  });

  it('lists the answers in the order of the round, not the order they were given', () => {
    const result = exportOf(round, answers({ 'C-1': 'approve', 'O-2': 'yes' }));
    expect(result.ok && result.data.answers.map((entry) => entry.item)).toEqual(['O-2', 'C-1']);
  });

  it('refuses while two answers conflict and returns the pair, with no JSON', () => {
    const result = exportOf(round, answers({ 'C-8': 'reject', 'O-3': 'yes' }));
    expect(result.ok).toBe(false);
    expect('problems' in result && result.problems.map((problem) => problem.items)).toEqual([['C-8', 'O-3']]);
    expect('json' in result).toBe(false);
  });

  it('refuses an empty note on a change and names the item', () => {
    const result = exportOf(round, answers({ 'C-5': 'change' }));
    expect(result.ok).toBe(false);
    expect('problems' in result && result.problems[0].message).toContain('C-5');
  });

  it('exports an empty set (everything unanswered)', () => {
    const result = exportOf(round, {});
    expect(result.ok && result.data.unanswered).toHaveLength(17);
  });
});
