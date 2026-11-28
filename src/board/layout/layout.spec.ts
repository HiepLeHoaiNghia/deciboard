import { describe, expect, it } from 'vitest';

import {
  clampWidth,
  compareWidth,
  loadLayout,
  MIN_WIDTH,
  moveWidth,
  PRESETS,
  presetWidth,
  saveLayout,
  STEP,
  widthOf
} from './layout';

describe('widths', () => {
  it('has three presets that give wide, balanced and narrow shares of the window', () => {
    expect(Object.keys(PRESETS)).toEqual(['wide', 'balanced', 'preview']);
    expect(presetWidth('wide', 1440)).toBeGreaterThan(presetWidth('balanced', 1440));
    expect(presetWidth('balanced', 1440)).toBeGreaterThan(presetWidth('preview', 1440));
  });

  it('never goes under the minimum nor leaves 300 px for the page', () => {
    expect(clampWidth(10, 1440)).toBe(MIN_WIDTH);
    expect(clampWidth(5000, 1440)).toBe(1140);
    expect(clampWidth(5000, 400)).toBe(MIN_WIDTH);
    expect(presetWidth('preview', 800)).toBe(MIN_WIDTH);
  });

  it('a dragged width wins over the preset', () => {
    expect(widthOf({ preset: 'balanced', px: 500 }, 1440)).toBe(500);
    expect(widthOf({ preset: 'balanced', px: null }, 1440)).toBe(presetWidth('balanced', 1440));
  });

  it('moves by 40 px, to the minimum with Home and to the maximum with End', () => {
    expect(moveWidth(500, 'ArrowLeft', 1440)).toBe(500 + STEP);
    expect(moveWidth(500, 'ArrowRight', 1440)).toBe(500 - STEP);
    expect(moveWidth(500, 'Home', 1440)).toBe(MIN_WIDTH);
    expect(moveWidth(500, 'End', 1440)).toBe(1140);
    expect(moveWidth(500, 'a', 1440)).toBeNull();
  });
});

describe('the remembered layout', () => {
  const memory = () => {
    const data: Record<string, string> = {};
    return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
  };

  it('starts open on the balanced preset with the first group open', () => {
    expect(loadLayout(memory(), 'r3', ['questions', 'components'])).toEqual({
      open: true,
      preset: 'balanced',
      px: null,
      sections: ['questions'],
      help: false
    });
  });

  it('comes back as it was saved, and ignores junk or a section that does not exist', () => {
    const storage = memory();
    saveLayout(storage, 'r3', { open: false, preset: 'wide', px: 480, sections: ['export', 'ghost'], help: true });
    expect(loadLayout(storage, 'r3', ['questions', 'export'])).toEqual({
      open: false,
      preset: 'wide',
      px: 480,
      sections: ['export'],
      help: true
    });
    storage.setItem('review-board-layout-r3', '{bad');
    expect(loadLayout(storage, 'r3', ['questions']).open).toBe(true);
  });

  it('works with no storage', () => {
    expect(loadLayout(null, 'r3', ['a']).open).toBe(true);
    expect(() => saveLayout(null, 'r3', { open: true, preset: 'wide', px: null, sections: [], help: false })).not.toThrow();
  });

  it('L1: a layout saved before the how-to could be folded reads as folded, and a value of the wrong type does too', () => {
    const storage = memory();
    storage.setItem('review-board-layout-r3', JSON.stringify({ open: false, preset: 'wide', px: 480, sections: ['a'] }));
    expect(loadLayout(storage, 'r3', ['a']).help).toBe(false);
    storage.setItem('review-board-layout-r3', JSON.stringify({ help: 'yes' }));
    expect(loadLayout(storage, 'r3', ['a']).help).toBe(false);
    storage.setItem('review-board-layout-r3', JSON.stringify({ help: true }));
    expect(loadLayout(storage, 'r3', ['a']).help).toBe(true);
  });
});

describe('compareWidth', () => {
  it('W9: the sidebar shrinks to the "wide page" share while Compare is open, and is never made wider than the person has it', () => {
    expect(compareWidth(504, 1440)).toBe(presetWidth('preview', 1440));
    expect(compareWidth(presetWidth('preview', 1440), 1440)).toBe(presetWidth('preview', 1440));
    expect(compareWidth(400, 2000)).toBe(400);
    expect(compareWidth(700, 2000)).toBe(presetWidth('preview', 2000));
  });
});
