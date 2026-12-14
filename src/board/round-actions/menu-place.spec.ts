// living-docs-exempt — spec only; docs/board-help.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { clampOffset, DEFAULT_PLACE, PLACE_KEY, readPlace, savePlace } from './menu-place';

const memory = (start: Record<string, string> = {}) => {
  const data = { ...start };
  return { data, getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
};

describe('where the floating menu is put', () => {
  it('P1: a place is kept and read back; anything that is not a place, and a store that refuses, give the default', () => {
    const store = memory();
    savePlace(store, { x: -120, y: 48, folded: true });
    expect(readPlace(store)).toEqual({ x: -120, y: 48, folded: true });
    for (const bad of ['', 'nope', '[]', 'null', '{"x":"1","y":null,"folded":"yes"}']) {
      const place = readPlace(memory({ [PLACE_KEY]: bad }));
      expect(place, bad).toEqual(DEFAULT_PLACE);
    }
    const refusing = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    expect(readPlace(refusing)).toEqual(DEFAULT_PLACE);
    expect(() => savePlace(refusing, DEFAULT_PLACE)).not.toThrow();
    expect(readPlace(null)).toEqual(DEFAULT_PLACE);
  });

  it('P1b: with nothing saved the menu starts folded on a phone; a place the person saved wins either way', () => { // living-docs-exempt — spec, issue #20
    expect(readPlace(memory(), true)).toEqual({ x: 0, y: 0, folded: true });
    expect(readPlace(memory(), false)).toEqual(DEFAULT_PLACE);
    expect(readPlace(memory({ [PLACE_KEY]: '{"x":5,"y":6,"folded":false}' }), true)).toEqual({ x: 5, y: 6, folded: false });
    expect(readPlace(null, true)).toEqual({ x: 0, y: 0, folded: true });
  });

  it('P2: the offset keeps the menu inside the room it has, on every side, measured from where it would be at no offset', () => {
    const area = { left: 4, top: 4, right: 804, bottom: 604 };
    // The menu is 40 x 160, at the top right corner of the room when it is not moved (left 744 to 784, top 72 to 232).
    const box = { left: 744, top: 72, right: 784, bottom: 232 };
    expect(clampOffset({ x: 0, y: 0 }, box, { x: 0, y: 0 }, area)).toEqual({ x: 0, y: 0 });
    expect(clampOffset({ x: -9999, y: -9999 }, box, { x: 0, y: 0 }, area)).toEqual({ x: -740, y: -68 });
    expect(clampOffset({ x: 9999, y: 9999 }, box, { x: 0, y: 0 }, area)).toEqual({ x: 20, y: 372 });
    // The same menu, already moved by (-100, 50): the box is where it is now, the answer is still against no offset.
    const moved = { left: 644, top: 122, right: 684, bottom: 282 };
    expect(clampOffset({ x: -9999, y: 9999 }, moved, { x: -100, y: 50 }, area)).toEqual({ x: -740, y: 372 });
  });

  it('P3: a room smaller than the menu holds it at its top left, so the handle can still be reached', () => {
    const tiny = { left: 4, top: 4, right: 24, bottom: 24 };
    const box = { left: 100, top: 100, right: 140, bottom: 260 };
    expect(clampOffset({ x: 500, y: 500 }, box, { x: 0, y: 0 }, tiny)).toEqual({ x: -96, y: -96 });
  });
});
