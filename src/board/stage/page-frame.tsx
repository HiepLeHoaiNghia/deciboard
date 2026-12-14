// living-docs-exempt — this repo has no docs/features; docs/board-help.md and the README describe the board.
import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';

import { useMessages } from '../i18n';

/** How wide the page under review is laid out: `null` is the width of the stage itself (what the board always did). */
export type Device = 'phone' | 'desktop' | null;

/** The width, in CSS pixels, the page is laid out at. A stage narrower than this shows the page scaled down, whole. */
export const DEVICE_WIDTH = { phone: 390, desktop: 1280 } as const;

const DEVICES = ['phone', 'desktop'] as const;
const WORDS = { phone: 'devicePhone', desktop: 'deviceDesktop' } as const;

/** The size of an element, kept up to date; zero until it is measured (and where there is no `ResizeObserver`). */
function useSize(ref: RefObject<HTMLElement | null>, watching: boolean) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!watching || !element) return undefined;
    const read = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, watching]);
  return size;
}

/** The box of the page at `width`, scaled by `scale` to fit a stage `stage` wide and `height` high, and centred; none while the stage is not measured. */
export function pageBox(width: number, stage: { width: number; height: number }): CSSProperties | undefined {
  if (stage.width <= 0 || stage.height <= 0) return undefined;
  const scale = Math.min(1, stage.width / width);
  return { width, height: stage.height / scale, left: (stage.width - width * scale) / 2, transform: `scale(${scale})` };
}

type Props = {
  device: Device;
  onDevice: (device: Device) => void;
  /** The frame, given by the caller so it keeps its own ref, address and load handler. It stays the same element whatever the device. */
  children: ReactNode;
};

/**
 * The page under review with a switch for the width it is laid out at: a phone (390 px) or a desktop (1280 px), scaled to fit the
 * stage; pressing the one that is on goes back to the width of the stage. The page itself is untouched: only the box around it changes.
 */
export function PageFrame({ device, onDevice, children }: Props) {
  const m = useMessages();
  const view = useRef<HTMLDivElement | null>(null);
  const size = useSize(view, device !== null);
  const box = device ? pageBox(DEVICE_WIDTH[device], size) : undefined;

  return (
    <>
      <div className='rb-device' role='group' aria-label={m.deviceLabel}>
        {DEVICES.map((name) => (
          <button
            key={name}
            type='button'
            className='rb-btn'
            aria-pressed={device === name}
            title={m.deviceTitle(DEVICE_WIDTH[name])}
            onClick={() => onDevice(device === name ? null : name)}
          >
            {m[WORDS[name]]}
          </button>
        ))}
      </div>
      {device ? (
        <p className='rb-device-note' role='note'>
          {m.deviceNote}
        </p>
      ) : null}
      <div className='rb-device-view' ref={view} data-device={box ? device : undefined}>
        <div className='rb-device-page' style={box}>
          {children}
        </div>
      </div>
    </>
  );
}
