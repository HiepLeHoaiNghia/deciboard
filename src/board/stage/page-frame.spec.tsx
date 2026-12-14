// living-docs-exempt — spec; docs/board-help.md and the README describe the board.
// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BEZEL, DEVICES, type Device, type DeviceChoice, PageFrame, pageBox, screenFor, screenOf } from './page-frame';

const choice = (device: Device, over: Partial<DeviceChoice> = {}): DeviceChoice => ({ device, rotated: false, size: { width: 390, height: 664 }, onDevice: () => undefined, onRotate: () => undefined, onSize: () => undefined, ...over });
const frame = (c: DeviceChoice) => (
  <PageFrame choice={c}>
    <iframe title='page' />
  </PageFrame>
);

describe('the device the page under review is laid out as', () => {
  it('D1: the page has the width and the height of the device; a stage narrower than it shows it scaled down, a wider one centres it at its own size; the edge is the same on screen at any scale', () => {
    // An iPad (810 x 1080) in a stage 416 wide: 400 is left after the edge, so about half size; the height is still the iPad's 1080.
    const small = pageBox(DEVICES.ipad, { width: 416 });
    expect(small?.scale).toBeCloseTo(400 / 810, 5);
    expect(small?.style).toMatchObject({ width: 810, height: 1080, left: BEZEL, top: BEZEL });
    // The edge is 8 px on screen: 8 / scale in the page's own pixels.
    expect(small?.style).toMatchObject({ '--rb-bezel': `${BEZEL / (400 / 810)}px` });
    // An iPhone 13 (390 x 664) on a laptop stage 900 wide: not scaled up, centred ((884 - 390) / 2 + 8 = 255 px from the left).
    expect(pageBox(DEVICES['iphone-13'], { width: 900 })).toMatchObject({ scale: 1, style: { width: 390, height: 664, left: 255, top: BEZEL, transform: 'scale(1)' } });
    // Not measured yet: no box, so the page keeps the stage's own size until it is.
    expect(pageBox(DEVICES['iphone-13'], { width: 0 })).toBeUndefined();
  });

  it('D2: a device held sideways swaps its width and height', () => {
    expect(screenOf('ipad', false)).toEqual({ width: 810, height: 1080 });
    expect(screenOf('ipad', true)).toEqual({ width: 1080, height: 810 });
    expect(screenOf('laptop', true)).toEqual({ width: 720, height: 1280 });
  });

  it('D3: the list has "fit the stage" and every device with its size; choosing one reports it, choosing "fit" reports none', () => {
    const onDevice = vi.fn();
    const { rerender } = render(frame(choice(null, { onDevice })));
    const list = screen.getByRole('combobox', { name: 'Device' });
    const texts = [...list.querySelectorAll('option')].map((option) => option.textContent);
    expect(texts).toEqual(['Fit the stage', 'iPhone SE · 375 × 667', 'iPhone 13 · 390 × 664', 'Pixel 7 · 412 × 839', 'iPad · 810 × 1080', 'Laptop · 1280 × 720', 'Responsive']);
    expect((list as HTMLSelectElement).value).toBe('');

    fireEvent.change(list, { target: { value: 'iphone-se' } });
    expect(onDevice).toHaveBeenLastCalledWith('iphone-se');

    rerender(frame(choice('iphone-se', { onDevice })));
    expect((screen.getByRole('combobox', { name: 'Device' }) as HTMLSelectElement).value).toBe('iphone-se');
    fireEvent.change(screen.getByRole('combobox', { name: 'Device' }), { target: { value: '' } });
    expect(onDevice).toHaveBeenLastCalledWith(null);
  });

  it('D4: Rotate, the scale and About are there only while a device is on; Rotate reports a press and shows when it is on', () => {
    const onRotate = vi.fn();
    const { rerender } = render(frame(choice(null, { onRotate })));
    expect(screen.queryByRole('button', { name: 'Rotate the device' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'About this preview' })).toBeNull();

    rerender(frame(choice('ipad', { onRotate })));
    const rotate = screen.getByRole('button', { name: 'Rotate the device' });
    expect(rotate.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(rotate);
    expect(onRotate).toHaveBeenCalledTimes(1);

    rerender(frame(choice('ipad', { onRotate, rotated: true })));
    expect(screen.getByRole('button', { name: 'Rotate the device' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('D5: the note that only the screen size changes is behind About, closed at first', () => {
    render(frame(choice('iphone-13')));
    expect(screen.queryByRole('note')).toBeNull();
    const about = screen.getByRole('button', { name: 'About this preview' });
    expect(about.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(about);
    expect(about.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('note').textContent).toMatch(/Only the screen size changes/);
    expect(screen.getByRole('note').textContent).toMatch(/real phone/);
    fireEvent.click(about);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('D6: the frame is the same element whichever device is on, so the page is not loaded again when the device changes', () => {
    const { rerender } = render(frame(choice(null)));
    const before = screen.getByTitle('page');
    rerender(frame(choice('laptop')));
    expect(screen.getByTitle('page')).toBe(before);
    rerender(frame(choice('pixel-7', { rotated: true })));
    expect(screen.getByTitle('page')).toBe(before);
  });

  it('D7: Responsive is a size the person sets: screenFor gives it, the two number boxes show it, and Rotate swaps its width and height', () => { // living-docs-exempt — spec
    const size = { width: 320, height: 500 };
    expect(screenFor(choice('responsive', { size }))).toEqual(size);
    expect(screenFor(choice('iphone-se', { size }))).toEqual({ width: 375, height: 667 });
    expect(screenFor(choice(null, { size }))).toBeNull();

    const onSize = vi.fn();
    const { rerender } = render(frame(choice('iphone-se', { size, onSize })));
    expect(screen.queryByRole('spinbutton', { name: 'Width in pixels' })).toBeNull();

    rerender(frame(choice('responsive', { size, onSize })));
    expect((screen.getByRole('spinbutton', { name: 'Width in pixels' }) as HTMLInputElement).value).toBe('320');
    expect((screen.getByRole('spinbutton', { name: 'Height in pixels' }) as HTMLInputElement).value).toBe('500');
    fireEvent.click(screen.getByRole('button', { name: 'Rotate the device' }));
    expect(onSize).toHaveBeenLastCalledWith({ width: 500, height: 320 });
  });
});
