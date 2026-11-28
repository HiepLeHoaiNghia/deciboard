import { describe, expect, it } from 'vitest';

import { rounds } from '../core/fixtures/rounds';
import type { Answers, Round } from '../core/round-types';

import { answersFileOf, answersOfFile } from './answers-file';

const round = rounds[0] as Round;
const T = '2026-10-18T10:00:00.000Z';
const entry = (answer: string, note = '') => ({ answer, note, timestamp: T });
const everyItem = (): Answers => Object.fromEntries(round.items.map((item) => [item.id, entry(item.options[0].value)]));

describe('answersFileOf', () => {
  it('is in progress with every item unanswered when nothing was answered', () => {
    const file = answersFileOf(round, {}, T);
    expect(file.status).toBe('in-progress');
    expect(file.round).toBe('r3');
    expect(file.updatedAt).toBe(T);
    expect(file.answers).toEqual([]);
    expect(file.unanswered).toHaveLength(17);
    expect(file.problems).toEqual([]);
  });

  it('lists the answers in the order of the round with the label of the option, and the unanswered ids', () => {
    const file = answersFileOf(round, { 'O-2': entry('yes'), 'O-1': entry('wait', 'ok') }, T);
    expect(file.answers.map((a) => a.item)).toEqual(['O-1', 'O-2']);
    expect(file.answers[1]).toMatchObject({ round: 'r3', item: 'O-2', answer: 'yes', label: 'Yes, ask first' });
    expect(file.answers[0].note).toBe('ok');
    expect(file.unanswered).not.toContain('O-1');
    expect(file.unanswered).toContain('O-3');
  });

  it('is answered when every item has an answer and nothing conflicts', () => {
    const file = answersFileOf(round, everyItem(), T);
    expect(file.status).toBe('answered');
    expect(file.unanswered).toEqual([]);
    expect(file.problems).toEqual([]);
  });

  it('stays in progress while two answers conflict, and names the pair in problems', () => {
    const answers = { ...everyItem(), 'C-2': entry('reject'), 'O-7': entry('yes') };
    const file = answersFileOf(round, answers, T);
    expect(file.status).toBe('in-progress');
    expect(file.unanswered).toEqual([]);
    expect(file.problems.join(' ')).toContain('C-2 = reject and O-7 = yes');
  });

  it('stays in progress while a change request has no note', () => {
    const file = answersFileOf(round, { ...everyItem(), 'C-1': entry('change') }, T);
    expect(file.status).toBe('in-progress');
    expect(file.problems.join(' ')).toContain('C-1');
  });

  it('keeps the answers it was given even while they conflict (a reload must bring them back)', () => {
    const file = answersFileOf(round, { 'C-2': entry('reject'), 'O-7': entry('yes') }, T);
    expect(file.answers.map((a) => a.item)).toEqual(['O-7', 'C-2']);
  });
});

describe('answersOfFile', () => {
  it('reads back what answersFileOf wrote, notes included', () => {
    const answers: Answers = { 'O-1': entry('wait', 'ask me'), 'C-1': entry('change', 'rounder') };
    expect(answersOfFile(round, answersFileOf(round, answers, T))).toEqual(answers);
  });

  it('drops an item the round does not know, an option it does not have, and another round file', () => {
    const file = {
      round: 'r3',
      answers: [
        { item: 'ZZ-1', answer: 'x', note: '', timestamp: T },
        { item: 'O-1', answer: 'nonsense', note: '', timestamp: T },
        { item: 'O-2', answer: 'no', note: '', timestamp: T }
      ]
    };
    expect(Object.keys(answersOfFile(round, file))).toEqual(['O-2']);
    expect(answersOfFile(round, { ...file, round: 'r9' })).toEqual({});
  });

  it('gives nothing for text that is not an answers file', () => {
    expect(answersOfFile(round, null)).toEqual({});
    expect(answersOfFile(round, 'x')).toEqual({});
    expect(answersOfFile(round, { round: 'r3', answers: 5 })).toEqual({});
  });

  it('accepts "none" (no preference) as an answer', () => {
    const file = { round: 'r3', answers: [{ item: 'O-1', answer: 'none', note: 'later', timestamp: T }] };
    expect(answersOfFile(round, file)['O-1']).toEqual({ answer: 'none', note: 'later', timestamp: T });
  });
});
