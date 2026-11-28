// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { NONE } from '../core/round-types';

import { fixtureAnswers, fixtureComplete, fixtureRound } from './fixtures';
import { buildRecord } from './record';

describe('the decision record', () => {
  it('R1: it carries the header: title, project, branch, agent, ticket, creation time, status and how many are answered', () => {
    const record = buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress' });
    expect(record.title).toBe('Pick the platform');
    expect(record.header).toEqual({ project: 'acme', branch: 'feat/login', agent: 'claude', ticket: 'GH-12', createdAt: '2026-11-09T10:00:00.000Z' });
    expect(record.status).toBe('in-progress');
    expect([record.answered, record.total]).toEqual([2, 3]);
    expect(record.section).toBeUndefined();
  });

  it('R1: a round with unanswered items is Incomplete and lists them', () => {
    const record = buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress' });
    expect(record.incomplete).toBe(true);
    expect(record.unanswered).toEqual(['Q-3']);
    expect(record.items.map((item) => item.answered)).toEqual([true, true, false]);
  });

  it('R1: a round with every item answered is not Incomplete', () => {
    const record = buildRecord({ round: fixtureRound, answers: fixtureComplete, status: 'answered' });
    expect(record.incomplete).toBe(false);
    expect(record.unanswered).toEqual([]);
  });

  it('R1: a conflict, or a missing note, or an open request to revise makes it Incomplete even when every item has an answer', () => {
    const conflicting = { ...fixtureRound, conflicts: [{ a: ['Q-1', 'sqs'] as [string, string], b: ['Q-2', 'jwt'] as [string, string], say: 'These two do not go together.' }] };
    expect(buildRecord({ round: conflicting, answers: fixtureComplete, status: 'in-progress' }).incomplete).toBe(true);
    const needsNote = { ...fixtureRound, items: fixtureRound.items.map((item) => (item.id === 'Q-3' ? { ...item, options: [{ ...item.options[0], needsNote: true }, item.options[1]] } : item)) };
    expect(buildRecord({ round: needsNote, answers: { ...fixtureComplete, 'Q-3': { answer: 'x', note: '', timestamp: '2026-11-10T09:10:00.000Z' } }, status: 'in-progress' }).incomplete).toBe(true);
    expect(buildRecord({ round: fixtureRound, answers: fixtureComplete, status: 'revision-requested' }).incomplete).toBe(true);
  });

  it('R1: a round without meta gives an empty header, not a failure', () => {
    const { meta: _meta, ...bare } = fixtureRound;
    expect(buildRecord({ round: bare, answers: fixtureComplete, status: 'answered' }).header).toEqual({});
  });

  it('R2: each item has its question, its reason, every option with the chosen and the recommended marked, the note and the time', () => {
    const [first, second] = buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress' }).items;
    expect(first).toMatchObject({ id: 'Q-1', question: 'Which queue carries the retries?', why: 'Retries must survive a restart.', note: 'Ops already runs the pager', answeredAt: '2026-11-10T09:00:00.000Z', answered: true });
    expect(first.options).toEqual([
      { value: 'kafka', label: 'Kafka cluster', chosen: false, recommended: true },
      { value: 'sqs', label: 'Amazon SQS', chosen: true, recommended: false }
    ]);
    expect(second.why).toBeUndefined();
    expect(second.options.map((option) => option.chosen)).toEqual([false, true]);
  });

  it('R2: an unanswered item lists its options with none chosen, and has no time', () => {
    const third = buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress' }).items[2];
    expect(third.options.every((option) => !option.chosen)).toBe(true);
    expect(third.answeredAt).toBeUndefined();
    expect(third.note).toBe('');
  });

  it('R2: "no preference" is an answer: it is chosen, with the wording of the round', () => {
    const record = buildRecord({ round: fixtureRound, answers: { ...fixtureComplete, 'Q-3': { answer: NONE, note: '', timestamp: '2026-11-10T09:10:00.000Z' } }, status: 'answered' });
    expect(record.items[2].answered).toBe(true);
    expect(record.items[2].noPreference).toBe('No preference');
    expect(record.items[2].options.every((option) => !option.chosen)).toBe(true);
  });

  it('R2: the diagram is the one of the chosen option, else the one of the item, else none', () => {
    const items = buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress' }).items;
    expect(items[0].diagram).toContain('SQS -> Worker');
    const kafka = buildRecord({ round: fixtureRound, answers: { 'Q-1': { answer: 'kafka', note: '', timestamp: '2026-11-10T09:00:00.000Z' } }, status: 'in-progress' }).items[0];
    expect(kafka.diagram).toContain('Queue -> *Worker');
    expect(items[1].diagram).toBeUndefined();
  });

  it('S1: a section holds only the items of that group, and says which section it is', () => {
    const record = buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress', section: 'infra' });
    expect(record.items.map((item) => item.id)).toEqual(['Q-1', 'Q-2']);
    expect(record.section).toEqual({ id: 'infra', label: 'Infrastructure' });
    expect([record.answered, record.total]).toEqual([2, 2]);
  });

  it('S1: Incomplete follows the section: a finished section of an unfinished round is not Incomplete, an unfinished one is', () => {
    expect(buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress', section: 'infra' }).incomplete).toBe(false);
    const app = buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress', section: 'app' });
    expect(app.incomplete).toBe(true);
    expect(app.unanswered).toEqual(['Q-3']);
  });

  it('S1: a section that is not in the round is an error that names the sections there are', () => {
    expect(() => buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress', section: 'nope' })).toThrow(/infra, app/);
  });

  it('E1: the words of the record follow the language of the round, English by default', () => {
    const english = buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress' }).labels;
    const vietnamese = buildRecord({ round: { ...fixtureRound, language: 'vi' }, answers: fixtureAnswers, status: 'in-progress' }).labels;
    expect(english.note).toBe('Note');
    expect(vietnamese.note).not.toBe(english.note);
    expect(Object.keys(vietnamese).sort()).toEqual(Object.keys(english).sort());
  });
});
