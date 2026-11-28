import type { Rect } from './placement';

/** The attribute of the overlay's own layer: its text is never measured as the page's text. */
export const LAYER = 'data-review-layer';

const intersect = (a: Rect, b: Rect): Rect => ({
  l: Math.max(a.l, b.l),
  t: Math.max(a.t, b.t),
  r: Math.min(a.r, b.r),
  b: Math.min(a.b, b.b)
});

const rectOf = (box: DOMRect): Rect => ({ l: box.left, t: box.top, r: box.right, b: box.bottom });

const shown = (element: Element) => element.checkVisibility({ visibilityProperty: true });

/** The elements a CSS selector finds; a selector the browser rejects finds nothing, and says so once. */
export function findAll(selector: string): Element[] {
  try {
    return Array.from(document.querySelectorAll(selector));
  } catch (error) {
    // eslint-disable-next-line no-console -- a selector the browser rejects is a mistake in the round data
    console.warn(`review: the selector ${selector} is not valid`, error);
    return [];
  }
}

/**
 * The part of an element a person can see: its box cut by every scrolling ancestor and by the window. `null` when nothing is left.
 * With `open`, the window does not cut the box (only the scrolling ancestors do): a box that runs past the edge of the window keeps its real
 * size, so an outline around it has no edge where the window ends and reads as "continues" instead of a closed sliver. The box is still
 * `null` when no part of it (2 px or more) is in the window.
 */
export function visibleBox(element: Element, view: Rect, { open = false }: { open?: boolean } = {}): Rect | null {
  if (!shown(element)) {
    return null;
  }
  const own = rectOf(element.getBoundingClientRect());
  let box = open ? own : intersect(own, view);
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (/auto|scroll|hidden|clip/.test(`${style.overflowX} ${style.overflowY}`)) {
      box = intersect(box, rectOf(parent.getBoundingClientRect()));
    }
  }
  const seen = open ? intersect(box, view) : box;
  return seen.r - seen.l >= 2 && seen.b - seen.t >= 2 ? box : null;
}

/** Every visible run of text on the page: a label that covers one hides it. The overlay's own layer is left out. */
export function textRects(view: Rect): Rect[] {
  const runs: Rect[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!node.textContent?.trim() || !parent || parent.closest(`[${LAYER}], script, style`) || !shown(parent)) {
      continue;
    }
    range.selectNodeContents(node);
    for (const box of Array.from(range.getClientRects())) {
      const clipped = intersect(rectOf(box), view);
      if (clipped.r > clipped.l && clipped.b > clipped.t) {
        runs.push(clipped);
      }
    }
  }
  return runs;
}
