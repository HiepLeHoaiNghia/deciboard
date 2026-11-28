// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { DEFAULT_FONT, FONT_KEY, FONT_SIZES, readFont, saveFont } from './font-size';

const memory = (initial?: string) => {
  const data = new Map<string, string>(initial === undefined ? [] : [[FONT_KEY, initial]]);
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
};

describe('the text size', () => {
  it('F1: the default is medium and is at least 14 px; the three sizes grow', () => {
    expect(DEFAULT_FONT).toBe('medium');
    expect(FONT_SIZES.medium).toBeGreaterThanOrEqual(14);
    expect(FONT_SIZES.medium).toBeGreaterThan(FONT_SIZES.small);
    expect(FONT_SIZES.large).toBeGreaterThan(FONT_SIZES.medium);
    expect(readFont(memory())).toBe('medium');
  });

  it('F2: a size that was saved is read back; saving writes the name, not the number', () => {
    const storage = memory();
    saveFont(storage, 'large');
    expect(storage.data.get(FONT_KEY)).toBe('large');
    expect(readFont(storage)).toBe('large');
  });

  it('F2: a value that is not a size, or a store that refuses, gives the default and throws nothing', () => {
    expect(readFont(memory('huge'))).toBe('medium');
    expect(readFont(memory('{"a":1}'))).toBe('medium');
    expect(readFont(null)).toBe('medium');
    const refusing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      }
    };
    expect(readFont(refusing)).toBe('medium');
    expect(() => saveFont(refusing, 'small')).not.toThrow();
    expect(() => saveFont(null, 'small')).not.toThrow();
  });
});
