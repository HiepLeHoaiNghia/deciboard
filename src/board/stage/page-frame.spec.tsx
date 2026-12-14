// living-docs-exempt — spec; docs/board-help.md and the README describe the board.
// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DEVICE_WIDTH, PageFrame, pageBox } from './page-frame';

describe('the width the page under review is laid out at', () => {
  it('D1: a stage narrower than the page shows it scaled down whole, from the left edge; a wider one shows it at its own size, centred', () => {
    // A desktop page (1280) in a stage 640 wide and 400 high: half size, so the page is laid out 800 high to fill 400.
    expect(pageBox(DEVICE_WIDTH.desktop, { width: 640, height: 400 })).toEqual({ width: 1280, height: 800, left: 0, transform: 'scale(0.5)' });
    // A phone page (390) on a laptop stage 900 wide: not scaled up, centred (255 px each side).
    expect(pageBox(DEVICE_WIDTH.phone, { width: 900, height: 600 })).toEqual({ width: 390, height: 600, left: 255, transform: 'scale(1)' });
    // Not measured yet: no box, so the page keeps the stage's own width until it is.
    expect(pageBox(DEVICE_WIDTH.phone, { width: 0, height: 0 })).toBeUndefined();
  });

  it('D2: Phone and Desktop are a pair of switches; pressing the one that is on goes back to the width of the stage', () => {
    const choose = vi.fn();
    const { rerender } = render(
      <PageFrame device={null} onDevice={choose}>
        <iframe title='page' />
      </PageFrame>
    );
    const phone = screen.getByRole('button', { name: 'Phone' });
    const desktop = screen.getByRole('button', { name: 'Desktop' });
    expect(phone.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(phone);
    expect(choose).toHaveBeenLastCalledWith('phone');
    fireEvent.click(desktop);
    expect(choose).toHaveBeenLastCalledWith('desktop');

    rerender(
      <PageFrame device='phone' onDevice={choose}>
        <iframe title='page' />
      </PageFrame>
    );
    expect(screen.getByRole('button', { name: 'Phone' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Phone' }));
    expect(choose).toHaveBeenLastCalledWith(null);
  });

  it('D3: the frame is the same element whichever width is on, so the page is not loaded again when the width changes', () => {
    const { rerender } = render(
      <PageFrame device={null} onDevice={() => undefined}>
        <iframe title='page' />
      </PageFrame>
    );
    const before = screen.getByTitle('page');
    rerender(
      <PageFrame device='desktop' onDevice={() => undefined}>
        <iframe title='page' />
      </PageFrame>
    );
    expect(screen.getByTitle('page')).toBe(before);
  });

  it('D4: the note that only the width changes is shown while a width is on, and not at the width of the stage', () => { // living-docs-exempt — spec
    const frame = (device: 'phone' | null) => (
      <PageFrame device={device} onDevice={() => undefined}>
        <iframe title='page' />
      </PageFrame>
    );
    const { rerender } = render(frame(null));
    expect(screen.queryByRole('note')).toBeNull();
    rerender(frame('phone'));
    expect(screen.getByRole('note').textContent).toMatch(/Only the width changes/);
    expect(screen.getByRole('note').textContent).toMatch(/real phone/);
  });
});
