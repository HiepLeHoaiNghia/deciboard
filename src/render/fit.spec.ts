// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { COMPARE_MIN_FIT, fitScale, MAX_FIT } from './fit';

describe('fitScale', () => {
  it('F1: a diagram smaller than its frame is enlarged to fill the tighter of the two sides', () => {
    expect(fitScale({ width: 1200, height: 800 }, { width: 600, height: 200 })).toBe(2);
    expect(fitScale({ width: 1200, height: 400 }, { width: 600, height: 200 })).toBe(2);
    expect(fitScale({ width: 1200, height: 300 }, { width: 600, height: 200 })).toBe(1.5);
  });

  it('F1: it is never below 1 (labels are never made smaller than they are drawn: zoom in, do not shrink)', () => {
    expect(fitScale({ width: 300, height: 200 }, { width: 600, height: 400 })).toBe(1);
    expect(fitScale({ width: 600, height: 400 }, { width: 600, height: 400 })).toBe(1);
  });

  it('F1: it stops at the ceiling', () => {
    expect(fitScale({ width: 5000, height: 5000 }, { width: 100, height: 100 })).toBe(MAX_FIT);
    expect(MAX_FIT).toBe(3);
  });

  it('F1: a frame that has not been measured, or a diagram with no size, gives 1', () => {
    expect(fitScale(null, { width: 600, height: 400 })).toBe(1);
    expect(fitScale({ width: 0, height: 0 }, { width: 600, height: 400 })).toBe(1);
    expect(fitScale({ width: 800, height: 600 }, { width: 0, height: 0 })).toBe(1);
  });
});

describe('fitScale with a lower floor (the compare view)', () => {
  it('F2: a diagram wider than its pane shrinks to fit, but never below the floor', () => {
    expect(fitScale({ width: 480, height: 400 }, { width: 600, height: 200 }, COMPARE_MIN_FIT)).toBe(0.8);
    expect(fitScale({ width: 300, height: 400 }, { width: 600, height: 200 }, COMPARE_MIN_FIT)).toBe(COMPARE_MIN_FIT);
    expect(COMPARE_MIN_FIT).toBe(0.75);
  });

  it('F2: a diagram that fits is enlarged as before, and the default floor is still 1', () => {
    expect(fitScale({ width: 1200, height: 800 }, { width: 600, height: 200 }, COMPARE_MIN_FIT)).toBe(2);
    expect(fitScale({ width: 300, height: 400 }, { width: 600, height: 200 })).toBe(1);
  });
});
