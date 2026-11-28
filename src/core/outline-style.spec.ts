import { describe, expect, it } from 'vitest';

import { contrastRatio, MIN_RING, MIN_TEXT, parseColor, type Rgb, ringsVisible } from './contrast';
import { DEFAULT_ACCENT, KIND_ACCENT, RING_DARK, RING_LIGHT } from './outline-colors';
import { accentFor, boxStyle, labelStyle, pulseCss, ringsOf } from './outline-style';

const rgb = (text: string): Rgb => {
  const color = parseColor(text);
  if (!color) {
    throw new Error(`not a colour: ${text}`);
  }
  return { r: color.r, g: color.g, b: color.b };
};

describe('the colours of the outline', () => {
  it('has the default accent #0b57d0, white for the inner ring and the label text, near-black for the hairline', () => {
    expect(DEFAULT_ACCENT).toBe('#0b57d0');
    expect(RING_LIGHT).toBe('#ffffff');
    expect(RING_DARK).toBe('#111111');
  });

  it('has an accent for every kind of mark that the label text (white) reads on at 4.5:1 or more', () => {
    for (const accent of [DEFAULT_ACCENT, KIND_ACCENT.reject, KIND_ACCENT.change]) {
      expect(contrastRatio(rgb(RING_LIGHT), rgb(accent)), accent).toBeGreaterThanOrEqual(MIN_TEXT);
    }
  });
});

describe('boxStyle: the two-ring outline', () => {
  const style = boxStyle('#0b57d0', { dashed: false });

  it('draws an accent ring of 3 px, a white ring of 2 px inside it and a near-black hairline of 1 px outside it', () => {
    expect(style.outline).toBe('3px solid #0b57d0');
    expect(style.outlineOffset).toBe('2px');
    expect(style.boxShadow).toBe('0 0 0 2px #ffffff, 0 0 0 6px #111111');
  });

  it('keeps the accent ring dashed for a highlight that is not Show me; the white and near-black rings stay solid', () => {
    const dashed = boxStyle('#0b57d0', { dashed: true });
    expect(dashed.outline).toBe('3px dashed #0b57d0');
    expect(dashed.boxShadow).toBe(style.boxShadow);
  });

  it('takes any accent: it is the only part of the outline that carries the identity', () => {
    expect(boxStyle('#b3261e', { dashed: false }).outline).toBe('3px solid #b3261e');
  });
});

describe('ringsOf and the invariant', () => {
  it('lists the rings from the target outwards: inner, accent, outer', () => {
    expect(ringsOf('#0b57d0').map((ring) => ring.name)).toEqual(['inner', 'accent', 'outer']);
  });

  it('at least one ring has 3:1 or more on the dark page of the mockup, which LinkText (1.9:1) missed', () => {
    expect(ringsVisible(rgb('#14161b'), ringsOf(DEFAULT_ACCENT))).toContain('inner');
  });

  it('on every grey, dark, light, yellow and a mid-grey, at least one ring has 3:1 or more', () => {
    for (const background of ['#000000', '#14161b', '#9a9a9a', '#ffffff', '#ffd400', '#7f7f7f', '#bdbdbd', '#0b57d0']) {
      expect(ringsVisible(rgb(background), ringsOf(DEFAULT_ACCENT)).length, background).toBeGreaterThan(0);
    }
  });

  it('property: for any background, a ring has 3:1 or more, whatever the accent is', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return Math.floor((seed / 4294967296) * 256);
    };
    for (let at = 0; at < 5000; at += 1) {
      const background: Rgb = { r: next(), g: next(), b: next() };
      const accent = `#${[next(), next(), next()].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
      const seen = ringsVisible(background, ringsOf(accent));
      expect(seen.length, `${JSON.stringify(background)} ${accent}`).toBeGreaterThan(0);
      expect(
        seen.some((name) => name === 'inner' || name === 'outer'),
        'it is the fixed pair that always shows'
      ).toBe(true);
    }
    expect(MIN_RING).toBe(3);
  });
});

describe('labelStyle', () => {
  const style = labelStyle('#0b57d0', 'system-ui');

  it('is white on the accent, with a white edge and a near-black hairline outside it', () => {
    expect(style.color).toBe('#ffffff');
    expect(style.background).toBe('#0b57d0');
    expect(style.border).toBe('1px solid #ffffff');
    expect(style.boxShadow).toBe('0 0 0 1px #111111');
  });

  it('puts the label text at 4.5:1 or more on its fill', () => {
    expect(contrastRatio(rgb(style.color), rgb(style.background))).toBeGreaterThanOrEqual(MIN_TEXT);
  });

  it('is 11 px bold in the font it is given', () => {
    expect(style.font).toBe('700 11px/16px system-ui');
  });
});

describe('pulseCss', () => {
  const css = pulseCss('.pulse');

  it('moves the outline and its two rings out and back, for the class given', () => {
    expect(css).toMatch(/@keyframes [\w-]+ \{[\s\S]*outline-offset: 4px/);
    expect(css).toMatch(/box-shadow: 0 0 0 4px #ffffff, 0 0 0 8px #111111/);
    expect(css).toMatch(/\.pulse \{ animation: [\w-]+ 1\.1s ease-in-out infinite; \}/);
  });

  it('stops for a person who asked for less motion', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.pulse \{ animation: none; \} \}/);
  });
});

describe('accentFor: the accent of a mark by its kind', () => {
  it('gives the accent of the round to an approved or proposed mark, and its own fixed accents to the others', () => {
    expect(accentFor('approve', '#1d6f42')).toBe('#1d6f42');
    expect(accentFor('reject', '#1d6f42')).toBe(KIND_ACCENT.reject);
    expect(accentFor('change', '#1d6f42')).toBe(KIND_ACCENT.change);
  });
});
