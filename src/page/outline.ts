import { accentOrDefault } from '../core/highlight-color';
import { boxStyle, labelStyle, pulseCss } from '../core/outline-style';
import { findAll, LAYER } from '../core/overlay-measure';
import { computePainted, type Painted } from '../core/overlay-paint';
import type { Mark, PreviewState, ShowMark } from '../core/protocol';

/** The room Show me keeps between the matches and the edge of the window, and where the markers sit. */
const EDGE = 24;

/** What the page script draws for `show` and `clear`; the runtime talks to this and a test can stand in for it. */
export type Outliner = {
  /**
   * Outlines the elements `target` finds, labelled; returns how many it found. A Show me (`pulse`) replaces the previous one. `accent`
   * is the colour of the accent ring and the label; a colour that would not pass validation, or none, gives the default accent.
   */
  show: (target: string, label: string, pulse: boolean, accent?: string) => number;
  /** Removes every outline. */
  clear: () => void;
  /** Removes the layer and every listener. */
  destroy: () => void;
};

type Wanted = { target: string; label: string; pulse: boolean };

const PULSE = pulseCss('[data-review-pulse]');
const REPAINT_DELAY = 40;

function boxOf({ box, pulse, accent }: Painted): HTMLElement {
  const element = document.createElement('div');
  Object.assign(element.style, {
    position: 'absolute',
    left: `${box.l}px`,
    top: `${box.t}px`,
    width: `${box.r - box.l}px`,
    height: `${box.b - box.t}px`,
    ...boxStyle(accent, { dashed: !pulse })
  });
  if (pulse) {
    element.setAttribute('data-review-pulse', '');
  }
  return element;
}

function labelOf(label: NonNullable<Painted['label']>, accent: string): HTMLElement {
  const element = document.createElement('b');
  element.textContent = label.text;
  Object.assign(element.style, {
    position: 'absolute',
    left: `${label.x}px`,
    top: `${label.y}px`,
    width: `${label.w}px`,
    height: `${label.h}px`,
    ...labelStyle(accent, getComputedStyle(document.body).fontFamily)
  });
  return element;
}

/**
 * Show me brings the matches of the target into view. When all of them fit in the window together they are centred as a group; when
 * they do not, the first one is centred (as before) and the others are reached through the markers at the edge (see `markersOf`).
 */
function reveal(target: string): void {
  const elements = findAll(target).filter((element) => element.checkVisibility());
  if (!elements[0]) {
    return;
  }
  const boxes = elements.map((element) => element.getBoundingClientRect());
  const top = Math.min(...boxes.map((box) => box.top));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  if (top >= 0 && bottom <= window.innerHeight) {
    return;
  }
  if (bottom - top <= window.innerHeight - 2 * EDGE) {
    const before = window.scrollY;
    window.scrollBy({ top: (top + bottom) / 2 - window.innerHeight / 2 });
    if (window.scrollY !== before) {
      return;
    }
  }
  elements[0].scrollIntoView({ block: 'center', inline: 'nearest' });
}

/** The matches of a Show me that are wholly out of the window, on each side, the nearest first. */
function offscreen(target: string): { above: Element[]; below: Element[] } {
  const above: Element[] = [];
  const below: Element[] = [];
  for (const element of findAll(target)) {
    if (!element.checkVisibility()) continue;
    const box = element.getBoundingClientRect();
    if (box.bottom <= 0) above.push(element);
    else if (box.top >= window.innerHeight) below.push(element);
  }
  return { above: above.reverse(), below };
}

/** A marker at the top or bottom edge ("↓ 1 more"): the outline has more matches out of sight; pressing it scrolls the nearest one to the middle. */
function markersOf(target: string, accent: string): HTMLElement[] {
  const { above, below } = offscreen(target);
  const font = getComputedStyle(document.body).fontFamily;
  return [
    { side: 'above', list: above, arrow: '\u2191' },
    { side: 'below', list: below, arrow: '\u2193' }
  ].flatMap(({ side, list, arrow }) => {
    if (list.length === 0) return [];
    const element = document.createElement('b');
    element.textContent = `${arrow} ${list.length} more`;
    element.title = `${list.length} more match${list.length === 1 ? '' : 'es'} ${side} (press to scroll)`;
    element.setAttribute('data-review-more', side);
    Object.assign(element.style, {
      position: 'absolute',
      left: '50%',
      transform: 'translateX(-50%)',
      [side === 'above' ? 'top' : 'bottom']: `${EDGE / 2}px`,
      height: '18px',
      pointerEvents: 'auto',
      cursor: 'pointer',
      ...labelStyle(accent, font)
    });
    element.addEventListener('click', () => list[0].scrollIntoView({ block: 'center', inline: 'nearest' }));
    return [element];
  });
}

/**
 * Draws in a fixed layer on the root element (outside `body`, so the page's own text measuring never sees it, and it takes no
 * clicks). It draws again when the page scrolls, resizes or changes.
 */
export function createOutliner(): Outliner {
  const wanted = new Map<string, Wanted>();
  let layer: HTMLElement | null = null;
  let timer = 0;
  let accent = accentOrDefault(undefined);

  const state = (): PreviewState => {
    const shown = wanted.get('show');
    const show: ShowMark | null = shown
      ? { id: 'show', selector: shown.target, text: shown.label, short: shown.label }
      : null;
    const marks: Mark[] = [...wanted.entries()]
      .filter(([key]) => key !== 'show')
      .map(([key, mark]) => ({ id: key, selector: mark.target, text: mark.label, short: mark.label, kind: 'approve' }));
    return { round: '', effects: { fx: {}, notes: {} }, show, marks, accent };
  };

  const paint = () => {
    window.clearTimeout(timer);
    if (wanted.size === 0 && !layer) {
      return;
    }
    if (!layer) {
      layer = document.createElement('div');
      layer.setAttribute(LAYER, '');
      layer.setAttribute('aria-hidden', 'true');
      layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000';
      document.documentElement.append(layer);
    }
    const style = document.createElement('style');
    style.textContent = PULSE;
    const drawn = wanted.size === 0 ? [] : computePainted(state());
    const shown = wanted.get('show');
    layer.replaceChildren(
      style,
      ...drawn.flatMap((item) => (item.label ? [boxOf(item), labelOf(item.label, item.accent)] : [boxOf(item)])),
      ...(shown && drawn.length > 0 ? markersOf(shown.target, accent) : [])
    );
  };
  const later = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(paint, REPAINT_DELAY);
  };

  const observer = new MutationObserver(later);
  const watch = () =>
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  if (document.body) {
    watch();
  } else {
    document.addEventListener('DOMContentLoaded', watch, { once: true });
  }
  window.addEventListener('scroll', later, true);
  window.addEventListener('resize', later);

  return {
    show: (target, label, pulse, wantedAccent) => {
      accent = accentOrDefault(wantedAccent);
      wanted.set(pulse ? 'show' : `${target}\u0000${label}`, { target, label, pulse });
      if (pulse) {
        reveal(target);
      }
      paint();
      return findAll(target).length;
    },
    clear: () => {
      wanted.clear();
      paint();
    },
    destroy: () => {
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('scroll', later, true);
      window.removeEventListener('resize', later);
      layer?.remove();
      layer = null;
      wanted.clear();
    }
  };
}
