// living-docs-exempt — spec; docs/board-help.md and the README describe the board.
// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { clampSide, MAX_SIZE, MIN_SIZE, resized, SizeBoxes } from './responsive-size';

describe('a size the person sets', () => {
  it('R1: a side is kept whole and inside the limits', () => {
    expect(clampSide(390.4)).toBe(390);
    expect(clampSide(5)).toBe(MIN_SIZE);
    expect(clampSide(99999)).toBe(MAX_SIZE);
  });

  it('R2: dragging an edge moves it by the pointer divided by the scale, on its own axis only, inside the limits', () => {
    const from = { width: 390, height: 664 };
    // At half scale 20 px of pointer is 40 px of page.
    expect(resized(from, 'width', 20, 999, 0.5)).toEqual({ width: 430, height: 664 });
    expect(resized(from, 'height', 999, -30, 0.5)).toEqual({ width: 390, height: 604 });
    expect(resized(from, 'both', 10, 10, 1)).toEqual({ width: 400, height: 674 });
    // Pulled past a limit it stops there.
    expect(resized(from, 'width', -5000, 0, 1).width).toBe(MIN_SIZE);
    expect(resized(from, 'height', 0, 99999, 1).height).toBe(MAX_SIZE);
  });

  it('R3: a number box takes what is typed only when it is a whole size inside the limits, so 320 can be typed through 3 and 32; leaving it puts the real value back', () => {
    const onSize = vi.fn();
    render(<SizeBoxes size={{ width: 390, height: 664 }} onSize={onSize} />);
    const width = screen.getByRole('spinbutton', { name: 'Width in pixels' }) as HTMLInputElement;

    fireEvent.change(width, { target: { value: '3' } });
    fireEvent.change(width, { target: { value: '32' } });
    expect(onSize).not.toHaveBeenCalled();
    expect(width.value).toBe('32');

    fireEvent.change(width, { target: { value: '320' } });
    expect(onSize).toHaveBeenLastCalledWith({ width: 320, height: 664 });

    fireEvent.change(width, { target: { value: '99999' } });
    expect(onSize).toHaveBeenCalledTimes(1);
    fireEvent.blur(width);
    expect(width.value).toBe('390');

    const height = screen.getByRole('spinbutton', { name: 'Height in pixels' });
    fireEvent.change(height, { target: { value: '800' } });
    expect(onSize).toHaveBeenLastCalledWith({ width: 390, height: 800 });
  });
});
