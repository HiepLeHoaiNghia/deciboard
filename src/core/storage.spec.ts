import { describe, expect, it } from 'vitest';

import ownerR3 from './fixtures/owner-r3.json';
import { rounds } from './fixtures/rounds';
import type { Answers, Round } from './round-types';
import { hashOf, loadAnswers, ownerAnswersOf, parseHash, saveAnswers, storageKey } from './storage';

const r3 = rounds.find((entry) => entry.id === 'r3') as Round;
const T0 = '2026-10-18T10:00:00.000Z';
const some: Answers = {
  'O-1': { answer: 'wait', note: '', timestamp: T0 },
  'C-3': { answer: 'change', note: 'bigger icon', timestamp: T0 }
};

/** A tiny in-memory Storage, enough for the module (it takes only getItem and setItem). */
const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value)
  };
};

// "Adding a round = adding an object": a second round, made here, shares nothing with r3.
const r4: Round = {
  id: 'r4',
  title: 'Round 4',
  how: 'how',
  noPreference: 'No preference',
  groups: [{ id: 'g', label: 'G', how: 'h' }],
  conflicts: [],
  items: [
    {
      id: 'X-1',
      group: 'g',
      question: 'q',
      story: 'pages-work--default',
      where: 'w',
      target: '[data-testid=x]',
      options: [{ value: 'a', label: 'A' }],
      example: 'e',
      onScreen: 'o',
      effect: 'X1'
    }
  ]
};

describe('storageKey', () => {
  it('is one key per round', () => {
    expect(storageKey(r3)).toBe('gh-review-r3');
    expect(storageKey(r4)).not.toBe(storageKey(r3));
  });
});

describe('saveAnswers and loadAnswers', () => {
  it('keeps answers per round: r4 does not see r3, and r3 comes back after r4 was used', () => {
    const storage = memory();
    saveAnswers(r3, storage, some);
    expect(loadAnswers(r4, storage, '')).toEqual({});
    saveAnswers(r4, storage, { 'X-1': { answer: 'a', note: '', timestamp: T0 } });
    expect(loadAnswers(r3, storage, '')).toEqual(some);
    expect(Object.keys(loadAnswers(r4, storage, ''))).toEqual(['X-1']);
  });

  it('starts empty for a new round: nothing is preselected', () => {
    expect(loadAnswers(r3, memory(), '')).toEqual({});
    expect(loadAnswers(r3, null, '')).toEqual({});
  });

  it('drops items and options that the round does not have, and survives broken JSON or a blocked storage', () => {
    const storage = memory();
    storage.data.set(
      storageKey(r3),
      JSON.stringify({
        'O-1': { answer: 'nope', note: '', timestamp: T0 },
        'Z-9': { answer: 'x', note: '', timestamp: T0 },
        'O-2': { answer: 'yes', note: '', timestamp: T0 }
      })
    );
    expect(Object.keys(loadAnswers(r3, storage, ''))).toEqual(['O-2']);
    storage.data.set(storageKey(r3), '{not json');
    expect(loadAnswers(r3, storage, '')).toEqual({});
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      }
    };
    expect(loadAnswers(r3, blocked, '')).toEqual({});
    expect(() => saveAnswers(r3, blocked, some)).not.toThrow();
  });
});

describe('the URL hash', () => {
  it('mirrors the answers (not the notes) as #round=…&item=answer', () => {
    expect(hashOf(r3, some)).toBe('#round=r3&O-1=wait&C-3=change');
    expect(hashOf(r3, {})).toBe('');
  });

  it('parses its own output, and ignores another round, unknown items and unknown options', () => {
    expect(
      Object.fromEntries(Object.entries(parseHash(r3, hashOf(r3, some))).map(([id, entry]) => [id, entry.answer]))
    ).toEqual({
      'O-1': 'wait',
      'C-3': 'change'
    });
    expect(parseHash(r3, '#round=r4&O-1=wait')).toEqual({});
    expect(parseHash(r3, '#round=r3&Z-1=a&O-1=nope&O-2=none')).toMatchObject({ 'O-2': { answer: 'none' } });
    expect(Object.keys(parseHash(r3, '#round=r3&Z-1=a&O-1=nope'))).toEqual([]);
  });

  it('a link carries the answers: the hash fills what storage lacks and wins over it, and the stored note stays', () => {
    const storage = memory();
    saveAnswers(r3, storage, some);
    const loaded = loadAnswers(r3, storage, '#round=r3&O-1=failed&O-4=yes');
    expect(loaded['O-1']).toMatchObject({ answer: 'failed' });
    expect(loaded['O-4']).toMatchObject({ answer: 'yes', note: '' });
    expect(loaded['C-3']).toEqual(some['C-3']);
  });
});

describe("the owner's answers of round r3", () => {
  it('has all 17 items, each an option of its item', () => {
    const loaded = ownerAnswersOf(r3, ownerR3);
    expect(Object.keys(loaded)).toEqual(r3.items.map((item) => item.id));
    for (const item of r3.items) {
      expect(
        item.options.map((option) => option.value),
        item.id
      ).toContain(loaded[item.id].answer);
    }
  });

  it('reproduces the file: same answers and the same time stamps', () => {
    const loaded = ownerAnswersOf(r3, ownerR3);
    for (const entry of ownerR3.answers) {
      expect(loaded[entry.item]).toEqual({ answer: entry.answer, note: '', timestamp: entry.timestamp });
    }
  });

  it('does not conflict with itself (so the owner can export it at once)', () => {
    const loaded = ownerAnswersOf(r3, ownerR3);
    expect(loaded['C-2'].answer).not.toBe('reject');
    expect(loaded['C-8'].answer).not.toBe('reject');
  });

  it('is offered only for a round that has an owner file', () => {
    expect(ownerAnswersOf(r4, ownerR3)).toEqual({});
  });
});
