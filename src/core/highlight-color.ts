import { contrastRatio, hslToRgb, MIN_TEXT, parseColor, type Rgb, rgbToHsl } from './contrast';
import { DEFAULT_ACCENT, RING_LIGHT } from './outline-colors';

export type AccentCheck = { ok: true; rgb: Rgb } | { ok: false; message: string; fix: string };

const SEPARATOR = String.raw`(?:\s*,\s*|\s+)`;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const RGB = new RegExp(String.raw`^rgb\(\s*(\d{1,3})${SEPARATOR}(\d{1,3})${SEPARATOR}(\d{1,3})\s*\)$`, 'i');
const HSL = new RegExp(
  String.raw`^hsl\(\s*(\d{1,3}(?:\.\d+)?)(?:deg)?${SEPARATOR}(\d{1,3}(?:\.\d+)?)%${SEPARATOR}(\d{1,3}(?:\.\d+)?)%\s*\)$`,
  'i'
);

/** What an author may write, said once: the fix of every refusal of a form. */
const FORMS =
  'Write the colour as #rgb, #rrggbb, an rgb function with three whole numbers from 0 to 255, or an hsl function (hue, saturation %, lightness %). ' +
  'var(), url(), expression, colour names such as red, colours with an alpha channel and every other form are refused: the colour is written into the page under review.';

/** The colour of text in one of the three allowed forms, `null` when it is in none of them or a number is out of range. */
function allowedColor(text: string): Rgb | null {
  const rgb = RGB.exec(text);
  const hsl = HSL.exec(text);
  const inRange = rgb
    ? rgb.slice(1).every((part) => Number(part) <= 255)
    : hsl !== null && Number(hsl[2]) <= 100 && Number(hsl[3]) <= 100;
  const color = HEX.test(text) || inRange ? parseColor(text) : null;
  return color ? { r: color.r, g: color.g, b: color.b } : null;
}

/** The same colour made darker, a little at a time, until it has 4.5:1 against white; the hue and saturation stay. */
function darkerAccent(rgb: Rgb): { color: string; ratio: number } {
  const white = parseColor(RING_LIGHT) as Rgb;
  const { h, s, l } = rgbToHsl(rgb);
  let step = Math.round(l * 200);
  let candidate = hslToRgb(h, s, step / 200);
  while (step > 0 && contrastRatio(white, candidate) < MIN_TEXT) {
    step -= 1;
    candidate = hslToRgb(h, s, step / 200);
  }
  const digits = [candidate.r, candidate.g, candidate.b].map((part) => part.toString(16).padStart(2, '0'));
  return { color: `#${digits.join('')}`, ratio: contrastRatio(white, candidate) };
}

/**
 * Whether a round may name this colour for its outline: one of the three safe forms (it is written into a style of the page under
 * review, so `var()`, `url()`, `expression` and the like are refused), and 4.5:1 or more against the white label text. A refusal
 * says what to write instead, including a darker value of the same colour when contrast is what is wrong.
 */
export function checkAccent(text: string): AccentCheck {
  const color = text.trim();
  const rgb = allowedColor(color);
  if (!rgb) {
    return {
      ok: false,
      message: `"highlight.color" is ${JSON.stringify(text)}, which is not a colour a round may use.`,
      fix: FORMS
    };
  }
  const ratio = contrastRatio(parseColor(RING_LIGHT) as Rgb, rgb);
  if (ratio < MIN_TEXT) {
    const darker = darkerAccent(rgb);
    return {
      ok: false,
      message: `"highlight.color" ${color} has a contrast of ${ratio.toFixed(1)}:1 with the white label text; 4.5:1 is needed for the label to be readable.`,
      fix: `Use a darker value of the colour, for example ${darker.color} (${darker.ratio.toFixed(1)}:1), or any other colour with at least 4.5:1 against white.`
    };
  }
  return { ok: true, rgb };
}

/** The colour for the outline: the one given when it passes `checkAccent`, else the default. The page uses this for what it is sent. */
export const accentOrDefault = (text: string | undefined): string =>
  text !== undefined && checkAccent(text).ok ? text.trim() : DEFAULT_ACCENT;

/** The accent of a round's outline: `highlight.color`, or the default accent when the round has none. */
export const accentOf = (round: { highlight?: { color?: string } }): string => accentOrDefault(round.highlight?.color);
