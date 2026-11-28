import { parseColor, type Rgb } from './contrast';
import { KIND_ACCENT, RING_DARK, RING_LIGHT } from './outline-colors';
import type { Mark } from './protocol';

/**
 * The outline of a target, from the target outwards: a white ring of 2 px, the accent ring of 3 px, a near-black hairline of 1 px. White and
 * near-black together always give one ring with 3:1 or more against any background (white up to a luminance of 0.30, near-black from
 * 0.12), so the outline is seen on dark, light and mid-tone pages and on images; the accent only says whose outline it is.
 */
const INNER = 2;
const ACCENT = 3;
const OUTER = 1;
/** Where the pulse moves the rings to, and back. */
const GROW = 2;

type Ring = { name: 'inner' | 'accent' | 'outer'; color: Rgb };

/** The rings of the outline with their colours, from the target outwards; an accent that is not a plain colour has no entry. */
export function ringsOf(accent: string): Ring[] {
  const colors = { inner: parseColor(RING_LIGHT), accent: parseColor(accent), outer: parseColor(RING_DARK) };
  return (['inner', 'accent', 'outer'] as const).flatMap((name) => {
    const color = colors[name];
    return color ? [{ name, color: { r: color.r, g: color.g, b: color.b } }] : [];
  });
}

/** The two rings that are box shadows, `grow` px further out. The accent ring is the outline, `INNER` px off the box. */
const shadows = (grow: number) =>
  `0 0 0 ${INNER + grow}px ${RING_LIGHT}, 0 0 0 ${INNER + ACCENT + OUTER + grow}px ${RING_DARK}`;

/** The style of the box drawn over a target (add position and size). `dashed` draws the accent ring dashed, the other two stay solid. */
export function boxStyle(accent: string, { dashed }: { dashed: boolean }) {
  return {
    outline: `${ACCENT}px ${dashed ? 'dashed' : 'solid'} ${accent}`,
    outlineOffset: `${INNER}px`,
    boxShadow: shadows(0),
    borderRadius: '2px'
  } as const;
}

/**
 * The style of the label beside a target (add position and size): white text on the accent (4.5:1 or more, which `highlight.color` must
 * keep), a white edge and a near-black hairline so the label stands off any background as the rings do.
 */
export function labelStyle(accent: string, font: string) {
  return {
    boxSizing: 'border-box',
    padding: '0 6px',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    font: `700 11px/16px ${font}`,
    color: RING_LIGHT,
    background: accent,
    border: `1px solid ${RING_LIGHT}`,
    boxShadow: `0 0 0 1px ${RING_DARK}`,
    borderRadius: '3px'
  } as const;
}

/**
 * The CSS of the pulse of Show me for the elements `selector` matches: the rings move out and back. It stops for a person who asked for
 * less motion (`prefers-reduced-motion`).
 */
export function pulseCss(selector: string): string {
  const keyframes = `@keyframes review-board-pulse { 0%, 100% { outline-offset: ${INNER}px; box-shadow: ${shadows(0)}; } 50% { outline-offset: ${INNER + GROW}px; box-shadow: ${shadows(GROW)}; } }`;
  return `${keyframes}
${selector} { animation: review-board-pulse 1.1s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { ${selector} { animation: none; } }`;
}

/** The accent a mark is drawn in: the round's for an approved or proposed one, a fixed one for a rejected one or a requested change. */
export function accentFor(kind: Mark['kind'], accent: string): string {
  return kind === 'approve' ? accent : KIND_ACCENT[kind];
}
