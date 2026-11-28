/** The sizes of the body text, in px. The default (`medium`) is 14, the floor the issue asks for; `small` is the person's own choice to go under it. */
export const FONT_SIZES = { small: 13, medium: 14, large: 16 } as const;
export type FontSize = keyof typeof FONT_SIZES;
export const FONT_NAMES = Object.keys(FONT_SIZES) as FontSize[];
export const DEFAULT_FONT: FontSize = 'medium';
/** One key for the whole browser: the size is the person's, not the round's. */
export const FONT_KEY = 'deciboard.font';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const isFont = (value: unknown): value is FontSize => typeof value === 'string' && value in FONT_SIZES;

/** The size the browser remembers; the default when there is none, it is not a size, or the store refuses. */
export function readFont(storage: Store | null): FontSize {
  try {
    const value = storage?.getItem(FONT_KEY);
    return isFont(value) ? value : DEFAULT_FONT;
  } catch {
    return DEFAULT_FONT;
  }
}

/** Remembers the size; a store that refuses is not an error (the size still applies until the page closes). */
export function saveFont(storage: Store | null, font: FontSize): void {
  try {
    storage?.setItem(FONT_KEY, font);
  } catch {
    // the choice is kept for this visit only
  }
}
