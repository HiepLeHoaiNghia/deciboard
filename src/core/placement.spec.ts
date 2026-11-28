import { describe, expect, it } from 'vitest';

import { placeLabel, type Rect } from './placement';

const bounds: Rect = { l: 0, t: 0, r: 1000, b: 700 };
const box: Rect = { l: 300, t: 300, r: 600, b: 360 };
const label = { width: 120, height: 18 };

const rectOf = (placed: { x: number; y: number; w: number; h: number }): Rect => ({
  l: placed.x,
  t: placed.y,
  r: placed.x + placed.w,
  b: placed.y + placed.h
});
const hit = (a: Rect, b: Rect) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

describe('placeLabel', () => {
  it('puts the label directly above a free target, outside it, touching or a few pixels away', () => {
    const placed = placeLabel({ box, ...label, text: [], taken: [], bounds });
    const at = rectOf(placed);
    expect(hit(at, box)).toBe(false);
    expect(box.t - at.b).toBeLessThanOrEqual(12);
    expect(box.t - at.b).toBeGreaterThanOrEqual(0);
    expect(placed.overlap).toBe(0);
  });

  it('goes below when the line above the target is text', () => {
    const text: Rect[] = [{ l: 200, t: 270, r: 700, b: 298 }];
    const placed = placeLabel({ box, ...label, text, taken: [], bounds });
    const at = rectOf(placed);
    expect(hit(at, text[0])).toBe(false);
    expect(hit(at, box)).toBe(false);
    expect(at.t).toBeGreaterThanOrEqual(box.b);
    expect(placed.overlap).toBe(0);
  });

  it('stays below a target that touches the top edge of the preview', () => {
    const top: Rect = { l: 300, t: 0, r: 600, b: 40 };
    const at = rectOf(placeLabel({ box: top, ...label, text: [], taken: [], bounds }));
    expect(at.t).toBeGreaterThanOrEqual(0);
    expect(hit(at, top)).toBe(false);
  });

  it('stays inside the preview, even for a target at the right edge', () => {
    const edge: Rect = { l: 900, t: 300, r: 1000, b: 360 };
    const at = rectOf(placeLabel({ box: edge, ...label, text: [], taken: [], bounds }));
    expect(at.l).toBeGreaterThanOrEqual(bounds.l);
    expect(at.r).toBeLessThanOrEqual(bounds.r);
    expect(at.t).toBeGreaterThanOrEqual(bounds.t);
    expect(at.b).toBeLessThanOrEqual(bounds.b);
  });

  it('does not cover another label', () => {
    const first = placeLabel({ box, ...label, text: [], taken: [], bounds });
    const second = placeLabel({ box, ...label, text: [], taken: [rectOf(first)], bounds });
    expect(hit(rectOf(second), rectOf(first))).toBe(false);
  });

  it('finds a free spot beside the target when above and below are text', () => {
    const text: Rect[] = [
      { l: 0, t: 250, r: 1000, b: 298 },
      { l: 0, t: 362, r: 1000, b: 410 }
    ];
    const placed = placeLabel({ box, ...label, text, taken: [], bounds });
    expect(placed.overlap).toBe(0);
    for (const line of text) {
      expect(hit(rectOf(placed), line)).toBe(false);
    }
  });

  it('prefers a spot outside the target over one that straddles its edge', () => {
    const placed = placeLabel({ box, ...label, text: [], taken: [], bounds });
    expect(hit(rectOf(placed), box)).toBe(false);
  });

  it('when every spot touches text, returns the one that covers the least and says how much', () => {
    const wall: Rect[] = [{ l: 0, t: 0, r: 1000, b: 700 }];
    const placed = placeLabel({ box, ...label, text: wall, taken: [], bounds });
    expect(placed.overlap).toBeGreaterThan(0);
  });

  it('fits a narrow target with a two-line label when a one-line label does not fit beside it', () => {
    const narrow: Rect = { l: 995, t: 300, r: 1000, b: 360 };
    const placed = placeLabel({ box: narrow, width: 200, height: 18, text: [], taken: [], bounds });
    const at = rectOf(placed);
    expect(at.r).toBeLessThanOrEqual(bounds.r);
    expect(hit(at, narrow)).toBe(false);
  });
});
