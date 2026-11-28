type Size = { width: number; height: number };

/** The most a diagram is enlarged to fill its frame. */
export const MAX_FIT = 3;

/** How far a diagram in the compare view may be shrunk to fit its pane: its smallest label is then about 8 px instead of 11 px. */
export const COMPARE_MIN_FIT = 0.75;

/**
 * The scale that makes a diagram of `natural` size fill the tighter side of its `frame`, from `floor` (1 unless given: a diagram is never
 * drawn smaller than it was made, so its labels never get small: it is enlarged or, when it does not fit, panned) to {@link MAX_FIT}. 1
 * while the frame has not been measured.
 */
export function fitScale(frame: Size | null, natural: Size, floor = 1): number {
  if (!frame || frame.width <= 0 || frame.height <= 0 || natural.width <= 0 || natural.height <= 0) return 1;
  return Math.min(MAX_FIT, Math.max(floor, Math.min(frame.width / natural.width, frame.height / natural.height)));
}
