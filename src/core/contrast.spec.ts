import { describe, expect, it } from 'vitest';

import {
  contrastRatio,
  effectiveBackground,
  MIN_RING,
  MIN_TEXT,
  parseColor,
  relativeLuminance,
  type Rgb,
  ringsVisible
} from './contrast';

const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const NEAR_BLACK: Rgb = { r: 17, g: 17, b: 17 };
const rgbOf = (text: string): Rgb => {
  const color = parseColor(text);
  if (!color) {
    throw new Error(`not a colour: ${text}`);
  }
  return { r: color.r, g: color.g, b: color.b };
};

describe('relativeLuminance and contrastRatio (WCAG 2.x)', () => {
  it('gives 0 for black and 1 for white', () => {
    expect(relativeLuminance(BLACK)).toBe(0);
    expect(relativeLuminance(WHITE)).toBeCloseTo(1, 10);
  });

  it('gives 21 for black on white, in either order, and 1 for a colour on itself', () => {
    expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 6);
    expect(contrastRatio(WHITE, BLACK)).toBeCloseTo(21, 6);
    expect(contrastRatio(rgbOf('#0b57d0'), rgbOf('#0b57d0'))).toBe(1);
  });

  it('measures the blue that LinkText gives on the dark page as about 1.9:1, the reason for the two-ring outline', () => {
    expect(contrastRatio(rgbOf('#0000ee'), rgbOf('#14161b'))).toBeCloseTo(1.9, 1);
  });

  it('knows a few published pairs: grey 777777 on white is 4.48:1, 767676 is 4.54:1', () => {
    expect(contrastRatio(rgbOf('#777777'), WHITE)).toBeCloseTo(4.48, 2);
    expect(contrastRatio(rgbOf('#767676'), WHITE)).toBeCloseTo(4.54, 2);
  });

  it('exports the two thresholds: 3:1 for a ring, 4.5:1 for the label text', () => {
    expect(MIN_RING).toBe(3);
    expect(MIN_TEXT).toBe(4.5);
  });
});

describe('parseColor', () => {
  it('reads hex in three, four, six and eight digits', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('#14161B')).toEqual({ r: 20, g: 22, b: 27, a: 1 });
    expect(parseColor('#00000080')?.a).toBeCloseTo(0.502, 2);
    expect(parseColor('#f008')?.a).toBeCloseTo(0.533, 2);
  });

  it('reads the forms a browser reports for a computed colour', () => {
    expect(parseColor('rgb(20, 22, 27)')).toEqual({ r: 20, g: 22, b: 27, a: 1 });
    expect(parseColor('rgba(20, 22, 27, 0.5)')).toEqual({ r: 20, g: 22, b: 27, a: 0.5 });
    expect(parseColor('rgb(20 22 27 / 25%)')).toEqual({ r: 20, g: 22, b: 27, a: 0.25 });
    expect(parseColor('rgba(0, 0, 0, 0)')?.a).toBe(0);
    expect(parseColor('transparent')?.a).toBe(0);
    expect(parseColor('color(srgb 0.5 0 1 / 0.5)')).toEqual({ r: 128, g: 0, b: 255, a: 0.5 });
  });

  it('reads color(srgb ...) with extra spaces, and does not backtrack on a long run of spaces with no closing bracket', () => {
    expect(parseColor('color(srgb   0.5  0 1 / 0.5)')).toEqual({ r: 128, g: 0, b: 255, a: 0.5 });
    const started = performance.now();
    expect(parseColor(`color(srgb ${' '.repeat(50_000)}`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(500); // plan-exempt — CodeQL alert on main. living-docs-exempt — spec
  });

  it('reads hsl', () => {
    expect(parseColor('hsl(0, 100%, 50%)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('hsl(120 100% 25%)')).toEqual({ r: 0, g: 128, b: 0, a: 1 });
    expect(parseColor('hsl(210deg 80% 40%)')).toEqual(parseColor('hsl(210, 80%, 40%)'));
  });

  it('gives null for anything else: a name, a variable, a url, text', () => {
    for (const text of ['red', 'var(--x)', 'url(x)', 'LinkText', '', '#12', '#ggg', 'rgb(1, 2)']) {
      expect(parseColor(text), text).toBeNull();
    }
  });
});

describe('effectiveBackground', () => {
  const mount = (html: string): HTMLElement => {
    document.body.innerHTML = html;
    return document.getElementById('t') as HTMLElement;
  };

  it('is the first ancestor, the element included, with a background that is not transparent', () => {
    expect(effectiveBackground(mount('<div style="background:#14161b"><p><b id="t">x</b></p></div>'))).toEqual({
      r: 20,
      g: 22,
      b: 27
    });
    expect(
      effectiveBackground(mount('<div style="background:#14161b"><b id="t" style="background:#ff0">x</b></div>'))
    ).toEqual({ r: 255, g: 255, b: 0 });
  });

  it('is white when no ancestor paints anything', () => {
    expect(effectiveBackground(mount('<p><b id="t">x</b></p>'))).toEqual(WHITE);
  });

  it('puts a translucent layer over the colour under it, over white at the bottom', () => {
    const half = effectiveBackground(mount('<div style="background:rgba(0,0,0,0.5)"><b id="t">x</b></div>'));
    expect(half.r).toBeCloseTo(127.5, 0);
    const stacked = effectiveBackground(
      mount('<div style="background:#000"><div style="background:rgba(255,255,255,0.5)"><b id="t">x</b></div></div>')
    );
    expect(stacked.g).toBeCloseTo(127.5, 0);
  });
});

describe('ringsVisible', () => {
  const rings = [
    { name: 'inner', color: WHITE },
    { name: 'accent', color: rgbOf('#0b57d0') },
    { name: 'outer', color: NEAR_BLACK }
  ];

  it('names the rings that have 3:1 or more against the background', () => {
    expect(ringsVisible(rgbOf('#14161b'), rings)).toEqual(['inner']);
    expect(ringsVisible(WHITE, rings)).toEqual(['accent', 'outer']);
  });

  it('on a mid-grey 9a9a9a the near-black ring is the one that carries (white is 2.7:1)', () => {
    expect(ringsVisible(rgbOf('#9a9a9a'), rings)).toContain('outer');
    expect(ringsVisible(rgbOf('#9a9a9a'), rings)).not.toContain('inner');
  });

  it('property: on any background at least one of white and near-black has 3:1, so the pair always shows', () => {
    const pair = [rings[0], rings[2]];
    let seed = 20261018;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let at = 0; at < 20000; at += 1) {
      const background: Rgb = { r: Math.floor(next() * 256), g: Math.floor(next() * 256), b: Math.floor(next() * 256) };
      expect(ringsVisible(background, pair).length, JSON.stringify(background)).toBeGreaterThan(0);
    }
  });

  it('property: every step of the grey ramp, 0 to 255, is covered', () => {
    const pair = [rings[0], rings[2]];
    for (let level = 0; level < 256; level += 1) {
      expect(ringsVisible({ r: level, g: level, b: level }, pair).length, `grey ${level}`).toBeGreaterThan(0);
    }
  });
});
