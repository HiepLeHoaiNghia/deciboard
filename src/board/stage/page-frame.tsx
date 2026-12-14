// living-docs-exempt — this repo has no docs/features; docs/board-help.md and the README describe the board.
import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';

import { useMessages } from '../i18n';

/** The devices the page can be laid out as: the size of the screen the page sees, in CSS pixels (the same sizes the browsers' own device lists use). */
export const DEVICES = {
  'iphone-se': { label: 'iPhone SE', width: 375, height: 667 },
  'iphone-13': { label: 'iPhone 13', width: 390, height: 664 },
  'pixel-7': { label: 'Pixel 7', width: 412, height: 839 },
  ipad: { label: 'iPad', width: 810, height: 1080 },
  laptop: { label: 'Laptop', width: 1280, height: 720 }
} as const;

export type DeviceId = keyof typeof DEVICES;

/** Which device the page is laid out as: `null` is the width and height of the stage itself (what the board always did). */
export type Device = DeviceId | null;

const IDS = Object.keys(DEVICES) as DeviceId[];

const isDevice = (value: string): value is DeviceId => value in DEVICES;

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

/**
 * The box of a page of `screen` size in a stage `stage` wide: its own width and height, scaled down (never up) to the width of the stage
 * and centred across it. The height is the device's, so a page that fills "the screen" has the screen's height; a stage not tall enough
 * scrolls. None while the stage is not measured.
 */
export function pageBox(screen: { width: number; height: number }, stage: { width: number }): CSSProperties | undefined {
  if (stage.width <= 0) return undefined;
  const scale = Math.min(1, stage.width / screen.width);
  return { width: screen.width, height: screen.height, left: (stage.width - screen.width * scale) / 2, transform: `scale(${scale})` };
}

type Props = {
  device: Device;
  onDevice: (device: Device) => void;
  /** The frame, given by the caller so it keeps its own ref, address and load handler. It stays the same element whatever the device. */
  children: ReactNode;
};

/**
 * The page under review with a choice of device: the page is laid out at the width and height of a phone, a tablet or a laptop, scaled to
 * the width of the stage; "fit the stage" is the width and height of the stage. The page itself is untouched: only the box around it changes.
 */
export function PageFrame({ device, onDevice, children }: Props) {
  const m = useMessages();
  const view = useRef<HTMLDivElement | null>(null);
  const size = useSize(view, device !== null);
  const box = device ? pageBox(DEVICES[device], size) : undefined;

  return (
    <>
      <label className='rb-device'>
        <span>{m.deviceLabel}</span>
        <select value={device ?? ''} onChange={(event) => onDevice(isDevice(event.target.value) ? event.target.value : null)}>
          <option value=''>{m.deviceFit}</option>
          {IDS.map((id) => (
            <option key={id} value={id}>
              {`${DEVICES[id].label} · ${DEVICES[id].width} × ${DEVICES[id].height}`}
            </option>
          ))}
        </select>
      </label>
      {device ? (
        <p className='rb-device-note' role='note' title={m.deviceNoteMore}>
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
