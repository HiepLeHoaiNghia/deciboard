// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { en } from './messages-en';
import { vi } from './messages-vi';

import { LANGUAGES, messagesFor } from './index';

type Table = Record<string, string | ((...args: never[]) => string)>;
const english = en as unknown as Table;
const vietnamese = vi as unknown as Table;
const ARGS = ['A-1', 2, 'QQ9'] as const;
const say = (value: Table[string]) => (typeof value === 'function' ? (value as unknown as (...args: unknown[]) => string)(...ARGS) : value);

describe('the message tables', () => {
  it('M1: English and Vietnamese have the same keys, of the same kind', () => {
    expect(Object.keys(vietnamese).sort()).toEqual(Object.keys(english).sort());
    for (const key of Object.keys(english)) {
      expect(typeof vietnamese[key], key).toBe(typeof english[key]);
    }
  });

  it('M1: every message is a text that is not empty, in both languages', () => {
    for (const [name, table] of [['en', english], ['vi', vietnamese]] as const) {
      for (const key of Object.keys(table)) {
        const text = say(table[key]);
        expect(typeof text, `${name}.${key}`).toBe('string');
        expect(text.trim().length, `${name}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('M1: a message with parameters keeps what it was given, in both languages', () => {
    for (const key of Object.keys(english)) {
      if (typeof english[key] !== 'function') continue;
      const wanted = ARGS.map(String).filter((arg) => say(english[key]).includes(arg));
      for (const arg of wanted) expect(say(vietnamese[key]), `vi.${key} lost ${arg}`).toContain(arg);
    }
  });

  it('M1: the Vietnamese is translated, not copied (at least nine in ten differ from the English)', () => {
    const keys = Object.keys(english);
    const same = keys.filter((key) => say(english[key]) === say(vietnamese[key]));
    expect(same.length / keys.length, `same as English: ${same.join(', ')}`).toBeLessThan(0.1);
  });

  it('M2: the two languages are listed, and an unknown or missing one gives English', () => {
    expect(LANGUAGES).toEqual(['en', 'vi']);
    expect(messagesFor('vi')).toBe(vi);
    expect(messagesFor('en')).toBe(en);
    expect(messagesFor(undefined)).toBe(en);
    expect(messagesFor('fr')).toBe(en);
  });
});
