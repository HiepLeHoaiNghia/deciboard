/** A rectangle in the preview's pixels: left, top, right, bottom. */
export type Rect = { l: number; t: number; r: number; b: number };

export type Placement = { x: number; y: number; w: number; h: number; overlap: number };

type Input = {
  /** The outlined target. */
  box: Rect;
  /** The size of the label. */
  width: number;
  height: number;
  /** Every text run of the preview. A label that covers one hides it. */
  text: readonly Rect[];
  /** Labels already placed. */
  taken: readonly Rect[];
  /** The visible preview: a label stays inside it. */
  bounds: Rect;
};

const GAPS = [2, 6, 12];
const BIG = 1_000_000;

const area = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));

const within = (spot: Rect, bounds: Rect) =>
  spot.l >= bounds.l && spot.t >= bounds.t && spot.r <= bounds.r && spot.b <= bounds.b;

/**
 * A label is always next to its box (at most 12 px away), on a spot that covers no text and no other label: outside first
 * (above, below, right, left), then straddling an edge a little more each step so the text stays clear. If every spot touches
 * text, the outside spot that covers the least wins, and `overlap` says how much (in px²).
 */
export function placeLabel({ box, width, height, text, taken, bounds }: Input): Placement {
  const clampX = (x: number) => Math.min(Math.max(x, bounds.l), bounds.r - width);
  const clampY = (y: number) => Math.min(Math.max(y, bounds.t), bounds.b - height);
  const across = [box.l, box.r - width, (box.l + box.r - width) / 2].map(clampX);
  const down = [box.t, box.b - height, (box.t + box.b - height) / 2].map(clampY);
  const spots = (x: number, y: number): Rect => ({ l: x, t: y, r: x + width, b: y + height });

  const outside = GAPS.flatMap((gap) => [
    ...across.map((x) => spots(x, box.t - height - gap)),
    ...across.map((x) => spots(x, box.b + gap)),
    ...down.map((y) => spots(box.r + gap, y)),
    ...down.map((y) => spots(box.l - width - gap, y))
  ]);
  const straddle: Rect[] = [];
  for (let step = 2; step <= height; step += 2) {
    straddle.push(
      ...across.flatMap((x) => [spots(x, box.t - height + step), spots(x, box.b - step)]),
      ...down.flatMap((y) => [spots(box.r - step, y), spots(box.l - width + step, y)])
    );
  }

  const cost = (spot: Rect) =>
    text.reduce((sum, run) => sum + area(spot, run), 0) +
    taken.reduce((sum, other) => sum + area(spot, other) * BIG, 0);
  const inside = (list: Rect[]) => list.filter((spot) => within(spot, bounds));
  const result = (spot: Rect, overlap: number): Placement => ({ x: spot.l, y: spot.t, w: width, h: height, overlap });

  const free = [...inside(outside), ...inside(straddle)].find((spot) => cost(spot) === 0);
  if (free) {
    return result(free, 0);
  }
  // Nothing is free: the outside spot with the least covered text (the corner of the preview when none fits inside it).
  const options = inside(outside);
  const candidates = options.length > 0 ? options : [spots(clampX(box.l), clampY(box.t - height - GAPS[0]))];
  const best = candidates.reduce((least, spot) => (cost(spot) < cost(least) ? spot : least));
  return result(best, cost(best));
}
