// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { visibleBox } from './overlay-measure';
import type { Rect } from './placement';

const view: Rect = { l: 0, t: 0, r: 1000, b: 700 };

/** A element whose box is what the test says (jsdom has no layout). */
const at = (box: Rect, parent: HTMLElement = document.body): HTMLElement => {
  const element = document.createElement('div');
  element.getBoundingClientRect = () => ({ left: box.l, top: box.t, right: box.r, bottom: box.b, width: box.r - box.l, height: box.b - box.t, x: box.l, y: box.t, toJSON: () => ({}) });
  element.checkVisibility = () => true;
  parent.append(element);
  return element;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('visibleBox and an outline that runs past the window (#54)', () => {
  it('V1: by default a box is cut by the window; with open it keeps its real size', () => {
    const tall = at({ l: 20, t: 650, r: 980, b: 1350 });
    expect(visibleBox(tall, view)).toEqual({ l: 20, t: 650, r: 980, b: 700 });
    expect(visibleBox(tall, view, { open: true })).toEqual({ l: 20, t: 650, r: 980, b: 1350 });
  });

  it('V2: a box with no part in the window (2 px or more) is nothing, open or not', () => {
    const below = at({ l: 20, t: 700, r: 980, b: 1400 });
    const sliver = at({ l: 20, t: 699, r: 980, b: 1400 });
    for (const open of [false, true]) {
      expect(visibleBox(below, view, { open })).toBeNull();
      expect(visibleBox(sliver, view, { open })).toBeNull();
    }
  });

  it('V3: a scrolling ancestor still cuts an open box', () => {
    const frame = at({ l: 0, t: 100, r: 500, b: 300 });
    frame.style.overflowX = 'auto';
    frame.style.overflowY = 'auto';
    const inner = at({ l: 10, t: 150, r: 490, b: 900 }, frame);
    expect(visibleBox(inner, view, { open: true })).toEqual({ l: 10, t: 150, r: 490, b: 300 });
  });
});
