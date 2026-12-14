// living-docs-exempt — spec; docs/board-help.md and the README describe the board.
// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DEVICES, type Device, PageFrame, pageBox } from './page-frame';

const frame = (device: Device, onDevice: (device: Device) => void = () => undefined) => (
  <PageFrame device={device} onDevice={onDevice}>
    <iframe title='page' />
  </PageFrame>
);

describe('the device the page under review is laid out as', () => {
  it('D1: the page has the width and the height of the device; a stage narrower than it shows it scaled down from the left edge, a wider one centres it at its own size', () => {
    // An iPad (810 x 1080) in a stage 405 wide: half size, the height is still the iPad's 1080.
    expect(pageBox(DEVICES.ipad, { width: 405 })).toEqual({ width: 810, height: 1080, left: 0, transform: 'scale(0.5)' });
    // An iPhone 13 (390 x 664) on a laptop stage 900 wide: not scaled up, centred (255 px each side).
    expect(pageBox(DEVICES['iphone-13'], { width: 900 })).toEqual({ width: 390, height: 664, left: 255, transform: 'scale(1)' });
    // Not measured yet: no box, so the page keeps the stage's own size until it is.
    expect(pageBox(DEVICES['iphone-13'], { width: 0 })).toBeUndefined();
  });

  it('D2: the list has "fit the stage" and every device with its size; choosing one reports it, choosing "fit" reports none', () => {
    const choose = vi.fn();
    const { rerender } = render(frame(null, choose));
    const list = screen.getByRole('combobox', { name: 'Device' });
    const texts = [...list.querySelectorAll('option')].map((option) => option.textContent);
    expect(texts).toEqual(['Fit the stage', 'iPhone SE · 375 × 667', 'iPhone 13 · 390 × 664', 'Pixel 7 · 412 × 839', 'iPad · 810 × 1080', 'Laptop · 1280 × 720']);
    expect((list as HTMLSelectElement).value).toBe('');

    fireEvent.change(list, { target: { value: 'iphone-se' } });
    expect(choose).toHaveBeenLastCalledWith('iphone-se');

    rerender(frame('iphone-se', choose));
    expect((screen.getByRole('combobox', { name: 'Device' }) as HTMLSelectElement).value).toBe('iphone-se');
    fireEvent.change(screen.getByRole('combobox', { name: 'Device' }), { target: { value: '' } });
    expect(choose).toHaveBeenLastCalledWith(null);
  });

  it('D3: the frame is the same element whichever device is on, so the page is not loaded again when the device changes', () => {
    const { rerender } = render(frame(null));
    const before = screen.getByTitle('page');
    rerender(frame('laptop'));
    expect(screen.getByTitle('page')).toBe(before);
    rerender(frame('pixel-7'));
    expect(screen.getByTitle('page')).toBe(before);
  });

  it('D4: the note that only the screen size changes is shown while a device is on, and not at the size of the stage', () => {
    const { rerender } = render(frame(null));
    expect(screen.queryByRole('note')).toBeNull();
    rerender(frame('iphone-13'));
    expect(screen.getByRole('note').textContent).toMatch(/Only the screen size changes/);
    expect(screen.getByRole('note').textContent).toMatch(/real phone/);
  });
});
