// living-docs-exempt — this repo has no docs/features; docs/board-help.md is updated in the same change.

/** Where the floating menu was put: how far from its place at the edge of the page, and whether it is folded to its handle. */
export type MenuPlace = { x: number; y: number; folded: boolean };

export const DEFAULT_PLACE: MenuPlace = { x: 0, y: 0, folded: false };

/** One key for the whole browser: where the menu sits is the person's choice, not the round's. */
export const PLACE_KEY = 'deciboard.menu';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The place the browser remembers; when there is none, it is not a place, or the store refuses, the default (folded if `foldedFirst`: a phone, where the open menu would cover the options). living-docs-exempt — issue #20. */
export function readPlace(storage: Store | null, foldedFirst = false): MenuPlace {
  const start = foldedFirst ? { ...DEFAULT_PLACE, folded: true } : DEFAULT_PLACE;
  try {
    const raw = storage?.getItem(PLACE_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== 'object' || value === null) return start;
    const x = 'x' in value ? value.x : undefined;
    const y = 'y' in value ? value.y : undefined;
    const folded = 'folded' in value ? value.folded : undefined;
    return { x: finite(x) ? x : 0, y: finite(y) ? y : 0, folded: folded === true };
  } catch {
    return start;
  }
}

/** Remembers the place; a store that refuses is not an error (the menu stays where it is until the page closes). */
export function savePlace(storage: Store | null, place: MenuPlace): void {
  try {
    storage?.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    // kept for this visit only
  }
}

/** A box, as the browser measures it. */
export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * The offset that keeps the menu inside `area` (the page under review, or the window), whatever was asked for. `box` is where the menu is
 * now, with `current` already applied: the room is worked out from where it would be at no offset. When the area is smaller than the menu
 * the menu is held at the top left of it, so its handle can still be reached.
 */
export function clampOffset(wanted: { x: number; y: number }, box: Box, current: { x: number; y: number }, area: Box): { x: number; y: number } {
  const home = { left: box.left - current.x, top: box.top - current.y, right: box.right - current.x, bottom: box.bottom - current.y };
  const along = (value: number, low: number, high: number) => Math.round(Math.max(low, Math.min(value, Math.max(low, high))));
  return {
    x: along(wanted.x, area.left - home.left, area.right - home.right),
    y: along(wanted.y, area.top - home.top, area.bottom - home.bottom)
  };
}
