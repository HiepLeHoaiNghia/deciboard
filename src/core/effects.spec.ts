import { describe, expect, it } from 'vitest';

import { rounds } from './fixtures/rounds';
import { effectsOf, marksOf } from './effects';
import type { Answers } from './round-types';

const round = rounds.find((entry) => entry.id === 'r3');
if (!round) {
  throw new Error('round r3 is missing');
}
const T0 = '2026-10-18T10:00:00.000Z';
const given = (pairs: Record<string, string>, notes: Record<string, string> = {}): Answers =>
  Object.fromEntries(
    Object.entries(pairs).map(([id, value]) => [id, { answer: value, note: notes[id] ?? '', timestamp: T0 }])
  );

describe('effectsOf', () => {
  it('is empty with no answer: the page renders as it does without the panel', () => {
    expect(effectsOf(round, {})).toEqual({ fx: {}, notes: {} });
  });

  it('maps each answered item to its effect key and the value of the option', () => {
    const { fx } = effectsOf(
      round,
      given({
        'O-1': 'failed',
        'O-2': 'no',
        'O-3': 'no',
        'O-4': 'no',
        'O-5': 'longest',
        'O-6': 'one-seat',
        'O-7': 'no',
        'O-8': 'retire',
        'O-9': 'local'
      })
    );
    expect(fx).toEqual({
      O1: 'failed',
      O2: 'no',
      O3: 'no',
      O4: 'no',
      O5: 'longest',
      O6: 'one-seat',
      O7: 'no',
      O8: 'retire',
      O9: 'local'
    });
  });

  it('maps a component answer to its key: approve, reject, change', () => {
    expect(
      effectsOf(round, given({ 'C-1': 'approve', 'C-4': 'reject', 'C-6': 'change' }, { 'C-6': 'two columns' })).fx
    ).toEqual({
      C1: 'approve',
      C4: 'reject',
      C6: 'change'
    });
  });

  it('leaves out "no preference": the screen keeps what it shows without an answer', () => {
    expect(effectsOf(round, given({ 'O-5': 'none', 'C-2': 'none' })).fx).toEqual({});
  });

  it('carries the note of a change answer (trimmed) and of nothing else', () => {
    const { notes } = effectsOf(
      round,
      given({ 'C-3': 'change', 'C-5': 'reject', 'O-2': 'yes' }, { 'C-3': '  larger text ', 'C-5': 'x', 'O-2': 'y' })
    );
    expect(notes).toEqual({ C3: 'larger text' });
  });
});

describe('marksOf', () => {
  it('draws nothing with no answer, no highlight and no Show me', () => {
    expect(marksOf(round, {}, [], null)).toEqual({ show: null, marks: [] });
  });

  it('marks the place of a component that is highlighted, as proposed when there is no answer or approve', () => {
    const { marks } = marksOf(round, given({ 'C-1': 'approve' }), ['C-1', 'C-2'], null);
    expect(marks.map((mark) => [mark.id, mark.text, mark.kind])).toEqual([
      ['C-1', 'Tabs: proposed', 'approve'],
      ['C-2', 'RadioGroup: proposed', 'approve']
    ]);
    expect(marks[0].selector).toBe(round.items.find((item) => item.id === 'C-1')?.highlight?.selector);
    expect(marks[0].short).toBe('Tabs');
  });

  it('says "today (rejected)" for a reject', () => {
    expect(marksOf(round, given({ 'C-5': 'reject' }), ['C-5'], null).marks[0].text).toBe('Table: today (rejected)');
  });

  it('always marks a change request, highlighted or not, with the note', () => {
    const { marks } = marksOf(round, given({ 'C-3': 'change' }, { 'C-3': 'larger text' }), [], null);
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ id: 'C-3', kind: 'change', text: 'EmptyState: change requested — larger text' });
  });

  it('shortens a long note to 48 characters with an ellipsis', () => {
    const note = 'a'.repeat(60);
    const { text } = marksOf(round, given({ 'C-3': 'change' }, { 'C-3': note }), [], null).marks[0];
    expect(text).toBe(`EmptyState: change requested — ${'a'.repeat(47)}…`);
  });

  it('does not mark a component that is not highlighted and has no change request', () => {
    expect(marksOf(round, given({ 'C-1': 'reject', 'C-2': 'approve' }), [], null).marks).toEqual([]);
  });

  it('turns an unknown or non-component id in the highlight list into nothing', () => {
    expect(marksOf(round, {}, ['O-1', 'Z-9'], null).marks).toEqual([]);
  });

  it('describes Show me as "Decision <id> is about this" on the item target', () => {
    const { show } = marksOf(round, {}, [], 'O-5');
    expect(show).toEqual({
      id: 'O-5',
      selector: round.items.find((item) => item.id === 'O-5')?.target,
      text: 'Decision O-5 is about this',
      short: 'Decision O-5'
    });
  });

  it('knows no item that is not in the round', () => {
    expect(marksOf(round, {}, [], 'Z-9').show).toBeNull();
  });
});
