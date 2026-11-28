import { describe, expect, it } from 'vitest';

import { contrastRatio, MIN_TEXT, parseColor, type Rgb } from './contrast';
import { accentOf, accentOrDefault, checkAccent } from './highlight-color';
import { DEFAULT_ACCENT } from './outline-colors';
import { roundJsonSchema } from './round-json-schema';
import { validateRound } from './round-validate';

const WHITE: Rgb = { r: 255, g: 255, b: 255 };

const round = (extra: Record<string, unknown> = {}) => ({
  id: 'r1',
  title: 'Round 1',
  how: 'Press Show me, then choose.',
  noPreference: 'I have no preference',
  groups: [{ id: 'g1', label: 'Questions', how: 'Each option changes the page.' }],
  items: [
    {
      id: 'Q-1',
      group: 'g1',
      question: 'Short or long?',
      where: 'Home · header',
      target: '#title',
      options: [{ value: 'short', label: 'Short' }],
      example: 'Short: Work.',
      onScreen: 'The title changes.',
      effect: 'Q1'
    }
  ],
  ...extra
});

const errorsOf = (highlight: unknown) => {
  const result = validateRound(round({ highlight }));
  if (result.ok) {
    throw new Error(`accepted: ${JSON.stringify(highlight)}`);
  }
  return result.errors;
};
const colorError = (color: unknown) => {
  const found = errorsOf({ color }).find((error) => error.path === '$.highlight.color');
  if (!found) {
    throw new Error(`no error at $.highlight.color for ${JSON.stringify(color)}`);
  }
  return found;
};

describe('checkAccent: the forms a round may use', () => {
  it.each([
    '#0b57d0',
    '#0B57D0',
    '#05d',
    'rgb(11, 87, 208)',
    'rgb(11 87 208)',
    'hsl(217, 90%, 42%)',
    'hsl(217 90% 42%)'
  ])('accepts %s', (color) => {
    const result = checkAccent(color);
    expect(result.ok, color).toBe(true);
  });

  it.each([
    'var(--brand)',
    'url(https://x.test/a.png)',
    'expression(alert(1))',
    'red',
    'LinkText',
    '#12345',
    '#0b57d0; background: url(x)',
    'rgb(11, 87, 208, 0.5)',
    'rgba(11, 87, 208, 0.5)',
    'rgb(300, 0, 0)',
    'hsl(217, 190%, 42%)',
    'rgb(var(--r), 0, 0)',
    'color-mix(in srgb, red, blue)',
    ''
  ])('refuses %s and says which forms are allowed', (color) => {
    const result = checkAccent(color);
    expect(result.ok, color).toBe(false);
    if (!result.ok) {
      expect(result.fix).toMatch(/#rrggbb/);
      expect(result.fix).toMatch(/hsl/);
      expect(result.fix).toMatch(/var\(\)/);
    }
  });
});

describe('checkAccent: contrast with the white label text', () => {
  it('accepts the default accent and anything with 4.5:1 or more against white', () => {
    const result = checkAccent(DEFAULT_ACCENT);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(contrastRatio(WHITE, result.rgb)).toBeGreaterThanOrEqual(MIN_TEXT);
    }
  });

  it('refuses a colour with less, says the ratio it has, and names a darker value that passes', () => {
    const result = checkAccent('#ffcc00');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/1\.\d:1/);
      expect(result.message).toMatch(/4\.5:1/);
      const darker = /#[0-9a-f]{6}/i.exec(result.fix)?.[0] ?? '';
      const parsed = parseColor(darker);
      expect(parsed, result.fix).not.toBeNull();
      expect(contrastRatio(WHITE, parsed as Rgb)).toBeGreaterThanOrEqual(MIN_TEXT);
    }
  });

  it('the darker value keeps the hue: it is the same colour made darker, not a grey', () => {
    const result = checkAccent('#ff9900');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const darker = parseColor(/#[0-9a-f]{6}/i.exec(result.fix)?.[0] ?? '') as Rgb;
      expect(darker.r).toBeGreaterThan(darker.b);
      expect(darker.g).toBeGreaterThan(darker.b);
    }
  });

  it('refuses white and light colours; the darker value for white is still a colour that passes', () => {
    for (const color of ['#ffffff', '#ffd400', '#7fdbff', 'hsl(60, 100%, 50%)', 'rgb(200, 200, 200)']) {
      const result = checkAccent(color);
      expect(result.ok, color).toBe(false);
      if (!result.ok) {
        const darker = parseColor(/#[0-9a-f]{6}/i.exec(result.fix)?.[0] ?? '') as Rgb;
        expect(contrastRatio(WHITE, darker), color).toBeGreaterThanOrEqual(MIN_TEXT);
      }
    }
  });
});

describe('validateRound with highlight', () => {
  it('accepts a round without highlight, and one with a good colour (it comes back as written)', () => {
    expect(validateRound(round()).ok).toBe(true);
    const result = validateRound(round({ highlight: { color: '#1d6f42' } }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.round.highlight).toEqual({ color: '#1d6f42' });
    }
  });

  it('accepts an empty highlight: the default accent then applies', () => {
    expect(validateRound(round({ highlight: {} })).ok).toBe(true);
  });

  it('refuses var() with the path of the colour and a fix that lists the forms', () => {
    const error = colorError('var(--brand)');
    expect(error.message).toContain('var(--brand)');
    expect(error.fix).toMatch(/#rrggbb/);
  });

  it('refuses a colour with too little contrast, at the colour, with the darker value in the fix', () => {
    const error = colorError('#ffcc00');
    expect(error.message).toMatch(/white/);
    expect(error.message).toMatch(/4\.5:1/);
    expect(error.fix).toMatch(/darker/);
    expect(error.fix).toMatch(/#[0-9a-f]{6}/i);
  });

  it('refuses a colour that is not text, and a key that is mistyped', () => {
    expect(colorError(12).fix).toMatch(/#rrggbb|colour/i);
    const typo = errorsOf({ colour: '#1d6f42' }).find((error) => error.path === '$.highlight.colour');
    expect(typo?.fix).toBe('Rename "colour" to "color".');
  });
});

describe('accentOf and accentOrDefault', () => {
  it('is the default accent when the round has none, and the colour of the round when it is good', () => {
    expect(accentOf({})).toBe(DEFAULT_ACCENT);
    expect(accentOf({ highlight: {} })).toBe(DEFAULT_ACCENT);
    expect(accentOf({ highlight: { color: '#1d6f42' } })).toBe('#1d6f42');
  });

  it('falls back to the default for a colour that would not pass validation, so a page is never given it', () => {
    for (const color of ['var(--x)', 'url(x)', '#ffcc00', 'red', 'rgb(1,2,3);x']) {
      expect(accentOf({ highlight: { color } }), color).toBe(DEFAULT_ACCENT);
      expect(accentOrDefault(color), color).toBe(DEFAULT_ACCENT);
    }
    expect(accentOrDefault(undefined)).toBe(DEFAULT_ACCENT);
  });
});

describe('the JSON Schema with highlight', () => {
  it('lists highlight.color as optional text that says the forms, and the contrast it needs', () => {
    const schema = roundJsonSchema() as {
      required: string[];
      properties: Record<string, { properties?: Record<string, { type?: string; description?: string }> }>;
    };
    expect(schema.properties).toHaveProperty('highlight');
    expect(schema.required).not.toContain('highlight');
    const color = schema.properties.highlight.properties?.color;
    expect(color?.type).toBe('string');
    expect(color?.description).toMatch(/4\.5:1/);
    expect(color?.description).toMatch(/#0b57d0/);
  });
});
