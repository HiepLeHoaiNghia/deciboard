import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';

import { answersFileOf, feedbackOfFile, revisedOfFile } from './answers-file';

const at = '2026-11-09T10:00:00.000Z';
const round = roundOf([item('I-1'), item('I-2')]);
const every = { 'I-1': { answer: 'a', note: '', timestamp: at }, 'I-2': { answer: 'b', note: 'n', timestamp: at } };
const request = { item: 'I-1', kind: 'revision' as const, reasons: ['Other'], note: 'why', timestamp: at, itemHash: 'h1' };

describe('the answers file with feedback', () => {
  it('F1: without feedback or revised marks the file has neither key, so it is what it always was', () => {
    const file = answersFileOf(round, every, at);
    expect(Object.keys(file)).toEqual(['round', 'status', 'submitted', 'lifecycle', 'updatedAt', 'answers', 'unanswered', 'problems']);
    expect(file.status).toBe('answered');
    expect(Object.keys(answersFileOf(round, every, at, { feedback: [], revised: [] }))).toEqual(Object.keys(file));
  });

  it('F2: with a request the status is revision-requested even when every item is answered; without it, answered', () => {
    expect(answersFileOf(round, every, at, { feedback: [request] }).status).toBe('revision-requested');
    expect(answersFileOf(round, {}, at, { feedback: [request] }).status).toBe('revision-requested');
    expect(answersFileOf(round, every, at).status).toBe('answered');
  });

  it('F3: asking for a revision keeps every answer, field by field, and lists the request', () => {
    const plain = answersFileOf(round, every, at);
    const asked = answersFileOf(round, every, at, { feedback: [request] });
    expect(asked.answers).toEqual(plain.answers);
    expect(asked.unanswered).toEqual(plain.unanswered);
    expect(asked.feedback).toEqual([request]);
  });

  it('F3: revised marks are listed in the file', () => {
    expect(answersFileOf(round, every, at, { revised: ['I-2'] }).revised).toEqual(['I-2']);
  });

  it('F1: reading a file back: feedbackOfFile and revisedOfFile return what is there, and nothing for an old file or another round', () => {
    const file = answersFileOf(round, every, at, { feedback: [request], revised: ['I-2'] });
    expect(feedbackOfFile(round, file)).toEqual([request]);
    expect(revisedOfFile(round, file)).toEqual(['I-2']);
    const old = answersFileOf(round, every, at);
    expect(feedbackOfFile(round, old)).toEqual([]);
    expect(revisedOfFile(round, old)).toEqual([]);
    expect(feedbackOfFile(round, { ...file, round: 'another' })).toEqual([]);
    expect(feedbackOfFile(round, null)).toEqual([]);
  });

  it('F4: a revised mark for an item the round does not have is dropped when read', () => {
    expect(revisedOfFile(round, { round: round.id, revised: ['I-2', 'GHOST', 7] })).toEqual(['I-2']);
  });
});
