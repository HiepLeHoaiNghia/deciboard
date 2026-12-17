/** A colour in sRGB, each channel 0 to 255. */
export type Rgb = { r: number; g: number; b: number };
export type Rgba = Rgb & { a: number };

/** WCAG 2.x: 3:1 for a graphic that must be seen (the outline), 4.5:1 for text of this size (the label). */
export const MIN_RING = 3;
export const MIN_TEXT = 4.5;

const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** WCAG relative luminance: 0 for black, 1 for white. */
export function relativeLuminance({ r, g, b }: Rgb): number {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast ratio of two opaque colours, 1 to 21, the same in either order. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [high, low] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** Hue 0 to 360, saturation and lightness 0 to 1, as the hsl notation names a colour; the result is rounded to whole channels. */
export function hslToRgb(hue: number, saturation: number, lightness: number): Rgb {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const sector = (((hue % 360) + 360) % 360) / 60;
  const second = chroma * (1 - Math.abs((sector % 2) - 1));
  const [r, g, b] = [
    [chroma, second, 0],
    [second, chroma, 0],
    [0, chroma, second],
    [0, second, chroma],
    [second, 0, chroma],
    [chroma, 0, second]
  ][Math.min(Math.floor(sector), 5)];
  const base = lightness - chroma / 2;
  const channel = (value: number) => Math.round((value + base) * 255);
  return { r: channel(r), g: channel(g), b: channel(b) };
}

/** The inverse of `hslToRgb`: hue 0 to 360, saturation and lightness 0 to 1. */
export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const high = Math.max(red, green, blue);
  const low = Math.min(red, green, blue);
  const lightness = (high + low) / 2;
  const spread = high - low;
  if (spread === 0) {
    return { h: 0, s: 0, l: lightness };
  }
  let sector = (red - green) / spread + 4;
  if (high === red) {
    sector = ((((green - blue) / spread) % 6) + 6) % 6;
  } else if (high === green) {
    sector = (blue - red) / spread + 2;
  }
  const hue = sector * 60;
  return { h: hue, s: spread / (1 - Math.abs(2 * lightness - 1)), l: lightness };
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)%?$/;

/** The numbers inside a function's brackets (`20, 22, 27` or `20 22 27 / 25%`), or `null` when one is not a number. */
function argumentsOf(text: string, name: RegExp): string[] | null {
  const inside = name.exec(text.trim())?.[1];
  const parts = inside?.split(/[\s,/]+/).filter(Boolean);
  return parts && parts.length >= 3 && parts.length <= 4 ? parts : null;
}

/** A number, or a percentage of `whole`, or `null`. */
function amount(part: string, whole: number): number | null {
  if (!NUMBER.test(part)) {
    return null;
  }
  return part.endsWith('%') ? (Number.parseFloat(part) / 100) * whole : Number.parseFloat(part);
}

/** The alpha of a colour from its optional last argument: 1 when there is none. */
function alphaOf(part: string | undefined): number | null {
  const value = part === undefined ? 1 : amount(part, 1);
  return value === null ? null : clamp(value, 0, 1);
}

function fromChannels(parts: string[] | null, scale: number, whole: number): Rgba | null {
  const channels = parts?.slice(0, 3).map((part) => amount(part, whole));
  const a = alphaOf(parts?.[3]);
  if (!channels || channels.length < 3 || channels.includes(null) || a === null) {
    return null;
  }
  const [r, g, b] = (channels as number[]).map((value) => clamp(Math.round(value * scale), 0, 255));
  return { r, g, b, a };
}

/**
 * A CSS colour as the browser reports it or an author writes it: hex (3, 4, 6, 8 digits), `rgb` and `rgba` (commas or spaces, alpha after
 * a comma or a slash), `hsl` and `hsla`, `transparent`, and `color(srgb …)`. `null` for a name, a variable, a url or anything else.
 */
export function parseColor(text: string): Rgba | null {
  const value = text.trim().toLowerCase();
  if (value === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  if (hex) {
    const long = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const [r, g, b, a] = [0, 2, 4, 6].map((at) => Number.parseInt(long.slice(at, at + 2) || 'ff', 16));
    return { r, g, b, a: a / 255 };
  }
  if (/^rgba?\(/.test(value)) {
    return fromChannels(argumentsOf(value, /^rgba?\(([^()]*)\)$/), 1, 255);
  }
  if (/^color\(\s*srgb\s/.test(value)) {
    return fromChannels(argumentsOf(value, /^color\(\s*srgb\s([^()]*)\)$/), 255, 1); // plan-exempt — CodeQL alert on main (the `\s+` before `[^()]*` backtracked). living-docs-exempt — no behaviour a doc describes
  }
  const hsl = /^hsla?\(/.test(value) ? argumentsOf(value, /^hsla?\(([^()]*)\)$/) : null;
  if (hsl) {
    const hue = Number.parseFloat(hsl[0].replace(/deg$/, ''));
    const [saturation, lightness] = [amount(hsl[1], 1), amount(hsl[2], 1)];
    const a = alphaOf(hsl[3]);
    if (
      /^[+-]?(?:\d+\.?\d*|\.\d+)(?:deg)?$/.test(hsl[0]) &&
      hsl[1].endsWith('%') &&
      hsl[2].endsWith('%') &&
      a !== null
    ) {
      return { ...hslToRgb(hue, clamp(saturation ?? 0, 0, 1), clamp(lightness ?? 0, 0, 1)), a };
    }
  }
  return null;
}

/** A translucent colour laid over an opaque one. */
const over = (top: Rgba, under: Rgb): Rgb => ({
  r: top.r * top.a + under.r * (1 - top.a),
  g: top.g * top.a + under.g * (1 - top.a),
  b: top.b * top.a + under.b * (1 - top.a)
});

/**
 * The colour a person sees under something, from the `background-color` of it and each of its ancestors, innermost first, as a browser
 * reports them. A layer that is transparent, or not a colour this module reads, adds nothing; with no layer at all the page is white.
 */
export function backgroundOf(layers: readonly string[]): Rgb {
  let under: Rgb = WHITE;
  for (const layer of [...layers].reverse()) {
    const color = parseColor(layer);
    if (color && color.a > 0) {
      under = over(color, under);
    }
  }
  return under;
}

/**
 * The background colour under an element: its own, or the first ancestor's that is not transparent, with translucent layers laid over
 * what is under them and white as the last resort. A background image is not read: the two-ring outline needs no reading of it.
 */
export function effectiveBackground(element: Element): Rgb {
  const layers: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    layers.push(getComputedStyle(node).backgroundColor);
  }
  return backgroundOf(layers);
}

/** The names of the rings that have at least 3:1 against the background. */
export function ringsVisible(background: Rgb, rings: readonly { name: string; color: Rgb }[]): string[] {
  return rings.filter((ring) => contrastRatio(ring.color, background) >= MIN_RING).map((ring) => ring.name);
}
