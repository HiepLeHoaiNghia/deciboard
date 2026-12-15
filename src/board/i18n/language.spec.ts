// living-docs-exempt — spec only; docs/responsive-language.md describes how the language of the board is chosen.
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { browserLanguage, LANGUAGE_KEY, languageOf, readLanguage, saveLanguage } from './language';

const memory = (start: Record<string, string> = {}) => {
  const data = { ...start };
  return { data, getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
};

describe('the language of the words of the board', () => {
  it('G1: the first language of the browser that the board has words for is taken, by its base (vi-VN is vi), in the order the person prefers them', () => {
    expect(browserLanguage(['vi-VN'])).toBe('vi');
    expect(browserLanguage(['fr-FR', 'en-GB', 'vi'])).toBe('en');
    expect(browserLanguage(['VI'])).toBe('vi');
    expect(browserLanguage(['fr-FR', 'de'])).toBeNull();
    expect(browserLanguage([])).toBeNull();
  });

  it('G2: what the person chose wins, then what the round says, then the browser, then English', () => {
    expect(languageOf({ chosen: 'vi', round: 'en', browser: ['en-US'] })).toBe('vi');
    expect(languageOf({ chosen: null, round: 'en', browser: ['vi-VN'] })).toBe('en');
    expect(languageOf({ chosen: null, round: undefined, browser: ['vi-VN'] })).toBe('vi');
    expect(languageOf({ chosen: null, round: undefined, browser: ['fr-FR'] })).toBe('en');
    expect(languageOf({ chosen: null, round: undefined, browser: [] })).toBe('en');
  });

  it('G3: a round language the board does not have is ignored, so the browser decides', () => {
    expect(languageOf({ chosen: null, round: 'fr', browser: ['vi'] })).toBe('vi');
  });

  it('G4: the choice is kept under one key for the whole browser and read back; anything else, and a store that refuses, give none', () => {
    const store = memory();
    expect(readLanguage(store)).toBeNull();
    saveLanguage(store, 'vi');
    expect(store.data[LANGUAGE_KEY]).toBe('vi');
    expect(readLanguage(store)).toBe('vi');
    expect(readLanguage(memory({ [LANGUAGE_KEY]: 'fr' }))).toBeNull();
    expect(readLanguage(memory({ [LANGUAGE_KEY]: '' }))).toBeNull();
    const refusing = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    expect(readLanguage(refusing)).toBeNull();
    expect(() => saveLanguage(refusing, 'en')).not.toThrow();
    expect(readLanguage(null)).toBeNull();
  });
});
