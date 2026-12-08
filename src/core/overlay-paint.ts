import { DEFAULT_ACCENT } from './outline-colors';
import { accentFor } from './outline-style';
import { findAll, textRects, visibleBox } from './overlay-measure';
import { placeLabel, type Placement, type Rect } from './placement';
import type { Mark, PreviewState } from './protocol';

export type Painted = {
  key: string;
  kind: Mark['kind'];
  /** Show me: the outline pulses. */
  pulse: boolean;
  /** The colour of the accent ring and the label: the round's for a proposal, a fixed one for a rejected mark or a requested change. */
  accent: string;
  box: Rect;
  label?: Placement & { text: string };
};

const MODAL = '[role="alertdialog"], [role="dialog"][aria-modal="true"]';
const LABEL_HEIGHT = 18;
const LABEL_PADDING = 20;

let canvas: CanvasRenderingContext2D | null = null;

/** The width a label needs: measured in its own font, so it is the real one. */
function widthOf(text: string): number {
  canvas ??= document.createElement('canvas').getContext('2d');
  if (!canvas) {
    return text.length * 7 + LABEL_PADDING;
  }
  canvas.font = `700 11px ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(canvas.measureText(text).width) + LABEL_PADDING;
}

type Target = { key: string; kind: Mark['kind']; pulse: boolean; text: string; short: string; selector: string };

const targetsOf = (state: PreviewState): Target[] => [
  ...(state.show ? [{ key: `show-${state.show.id}`, kind: 'approve' as const, pulse: true, ...state.show }] : []),
  ...state.marks.map((mark) => ({ ...mark, key: `mark-${mark.id}`, pulse: false }))
];

/**
 * Where to draw the outlines and labels for the current page. A label goes beside its box (never on it) in a spot that covers no text and
 * no other label; if the long text finds no free spot the short one is tried. A modal dialog clears everything (an outline would
 * lie over it). Only the first match of a Show me gets a label; every match of a highlight does. With `labels: false` only the boxes are
 * worked out (no text is measured, no label placed): the cheap pass that follows a page while it moves.
 */
export function computePainted(state: PreviewState, { labels = true }: { labels?: boolean } = {}): Painted[] {
  // Only a modal that is open counts: a drawer that is closed (hidden, or aria-hidden) is in the markup of many pages.
  if (
    Array.from(document.querySelectorAll(MODAL)).some(
      (modal) => modal.getAttribute('aria-hidden') !== 'true' && modal.checkVisibility()
    )
  ) {
    return [];
  }
  const view: Rect = { l: 0, t: 0, r: window.innerWidth, b: window.innerHeight };
  // A box that runs past the window stays open (see `visibleBox`); the first match that is drawn carries the label of a Show me, even when an earlier one is out of sight.
  const found = targetsOf(state).flatMap((target) =>
    findAll(target.selector)
      .flatMap((element) => {
        const box = visibleBox(element, view, { open: true });
        return box ? [{ target, box }] : [];
      })
      .map((hit, drawn) => ({ ...hit, labelled: !hit.target.pulse || drawn === 0 }))
  );
  const text = labels && found.length > 0 ? textRects(view) : [];
  const taken: Rect[] = [];
  return found.map(({ target, box, labelled }, index) => {
    const painted: Painted = {
      key: `${target.key}-${index}`,
      kind: target.kind,
      pulse: target.pulse,
      accent: accentFor(target.kind, state.accent ?? DEFAULT_ACCENT),
      box
    };
    if (!labelled || !labels) {
      return painted;
    }
    // The label goes beside the part of the box that is in the window, not beside an edge that is out of sight.
    const inView: Rect = { l: Math.max(box.l, view.l), t: Math.max(box.t, view.t), r: Math.min(box.r, view.r), b: Math.min(box.b, view.b) };
    const tries = [target.text, target.short]
      .filter((value, at, all) => all.indexOf(value) === at)
      .map((value) => {
        const spot = placeLabel({ box: inView, width: widthOf(value), height: LABEL_HEIGHT, text, taken, bounds: view });
        return { ...spot, text: value };
      });
    const best = tries.reduce((least, spot) => (spot.overlap < least.overlap ? spot : least));
    taken.push({ l: best.x, t: best.y, r: best.x + best.w, b: best.y + best.h });
    return { ...painted, label: best };
  });
}
