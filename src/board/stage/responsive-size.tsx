// living-docs-exempt — this repo has no docs/features; docs/board-help.md and the README describe the board.
import { type PointerEvent, useEffect, useRef, useState } from 'react';

import { useMessages } from '../i18n';

/** The size of a screen the page is laid out at, in CSS pixels. */
export type Size = { width: number; height: number };

/** The smallest and the largest side a custom size may have. */
export const MIN_SIZE = 120;
export const MAX_SIZE = 2560;

/** A side kept inside the limits, whole. */
export const clampSide = (value: number): number => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(value)));

/** One side as a number box. What is typed is kept as typed until it is a whole number inside the limits (so "390" can be typed through "3" and "39"); leaving the box puts the real value back. */
function NumberBox({ label, value, onValue }: { label: string; value: number; onValue: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return (
    <input
      type='number'
      className='rb-device-number'
      inputMode='numeric'
      aria-label={label}
      min={MIN_SIZE}
      max={MAX_SIZE}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
        const side = Number.parseInt(event.target.value, 10);
        if (side >= MIN_SIZE && side <= MAX_SIZE) onValue(side);
      }}
      onBlur={() => setDraft(String(value))}
    />
  );
}

/** The width and the height of a custom size, as two number boxes with a × between. */
export function SizeBoxes({ size, onSize }: { size: Size; onSize: (size: Size) => void }) {
  const m = useMessages();
  return (
    <span className='rb-device-size'>
      <NumberBox label={m.deviceWidth} value={size.width} onValue={(width) => onSize({ ...size, width })} />
      <span aria-hidden='true'>×</span>
      <NumberBox label={m.deviceHeight} value={size.height} onValue={(height) => onSize({ ...size, height })} />
    </span>
  );
}

/** The page as it is drawn in its stage, in pixels on screen. */
export type Shown = { left: number; top: number; width: number; height: number };

export type Axis = 'width' | 'height' | 'both'; // living-docs-exempt — docs/board-help.md and the README describe the board
const AXES: Axis[] = ['width', 'height', 'both'];
const HIT = 12;

/**
 * The size after an edge is dragged by (`dx`, `dy`) pixels on screen: that many divided by the scale in the page's own pixels, on the
 * axis that is dragged, kept inside the limits.
 */
export function resized(from: Size, axis: Axis, dx: number, dy: number, scale: number): Size {
  return {
    width: axis === 'height' ? from.width : clampSide(from.width + dx / scale),
    height: axis === 'width' ? from.height : clampSide(from.height + dy / scale)
  };
}

/** Where each grip is: over the edge of the device (and a little of the page), its reach along the edge, and the cursor on it. */
const PLACES: Record<Axis, (shown: Shown) => { left: number; top: number; width: number; height: number; cursor: string }> = {
  width: (s) => ({ left: s.left + s.width - 4, top: s.top, width: HIT, height: s.height, cursor: 'ew-resize' }),
  height: (s) => ({ left: s.left, top: s.top + s.height - 4, width: s.width, height: HIT, cursor: 'ns-resize' }),
  both: (s) => ({ left: s.left + s.width - 4, top: s.top + s.height - 4, width: HIT + 4, height: HIT + 4, cursor: 'nwse-resize' })
};

/**
 * The grips to drag the right edge, the bottom edge and the corner of the device. A move of the pointer by some pixels on screen is
 * that many divided by the scale in the page's own pixels. The scale is the one of the moment the drag began: the page is drawn at a new
 * scale as its size changes (a page wider than the stage is fitted to it), and a scale that moved under the pointer would make the edge
 * run ahead of it. living-docs-exempt — docs/board-help.md and the README describe the board.
 */
export function Grips({ shown, scale, size, onSize }: { shown: Shown; scale: number; size: Size; onSize: (size: Size) => void }) {
  const drag = useRef<{ x: number; y: number; from: Size; axis: Axis; scale: number } | null>(null);

  const move = (event: PointerEvent<HTMLElement>) => {
    const from = drag.current;
    if (!from) return;
    onSize(resized(from.from, from.axis, event.clientX - from.x, event.clientY - from.y, from.scale));
  };

  return (
    <>
      {AXES.map((axis) => {
        const { cursor, ...place } = PLACES[axis](shown);
        return (
          <div
            key={axis}
            className='rb-device-grip'
            data-axis={axis}
            aria-hidden='true'
            style={{ ...place, cursor }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId); // living-docs-exempt — pointer capture keeps the drag when the pointer is over the page
              drag.current = { x: event.clientX, y: event.clientY, from: size, axis, scale };
              event.preventDefault();
            }}
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          />
        );
      })}
    </>
  );
}
