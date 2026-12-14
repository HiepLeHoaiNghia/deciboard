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

/** What the person chose: the device, and whether it is held sideways. Kept by the stage so it lasts from item to item. */
export type DeviceChoice = { device: Device; rotated: boolean; onDevice: (device: Device) => void; onRotate: () => void };

/** The edge drawn round the page like the body of the device, in pixels on screen. */
export const BEZEL = 8;

const IDS = Object.keys(DEVICES) as DeviceId[];

const isDevice = (value: string): value is DeviceId => value in DEVICES;

/** The screen of a device: its own width and height, swapped when it is held sideways. */
export function screenOf(device: DeviceId, rotated: boolean): { width: number; height: number } {
  const { width, height } = DEVICES[device];
  return rotated ? { width: height, height: width } : { width, height };
}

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
 * The box of a page of `screen` size in a stage `stage` wide, and the scale it is drawn at: its own width and height, scaled down (never
 * up) to the width of the stage less the edge, and centred across it. The height is the device's, so a page that fills "the screen" has
 * the screen's height; a stage not tall enough scrolls. `--rb-bezel` is the edge in the page's own pixels, so it is `BEZEL` on screen at
 * any scale. None while the stage is not measured.
 */
export function pageBox(screen: { width: number; height: number }, stage: { width: number }): { style: CSSProperties; scale: number } | undefined {
  if (stage.width <= 0) return undefined;
  const room = Math.max(1, stage.width - 2 * BEZEL);
  const scale = Math.min(1, room / screen.width);
  const style = {
    width: screen.width,
    height: screen.height,
    left: BEZEL + (room - screen.width * scale) / 2,
    top: BEZEL,
    transform: `scale(${scale})`,
    '--rb-bezel': `${BEZEL / scale}px`
  } as CSSProperties;
  return { style, scale };
}

type Props = {
  choice: DeviceChoice;
  /** The frame, given by the caller so it keeps its own ref, address and load handler. It stays the same element whatever the device. */
  children: ReactNode;
};

/**
 * The page under review with a choice of device: the page is laid out at the width and height of a phone, a tablet or a laptop (sideways
 * if asked), inside an edge like the body of the device, scaled to the width of the stage; "fit the stage" is the width and height of the
 * stage. The page itself is untouched: only the box around it changes.
 */
export function PageFrame({ choice, children }: Props) {
  const { device, rotated, onDevice, onRotate } = choice;
  const m = useMessages();
  const view = useRef<HTMLDivElement | null>(null);
  const [about, setAbout] = useState(false);
  const size = useSize(view, device !== null);
  const box = device ? pageBox(screenOf(device, rotated), size) : undefined;

  return (
    <>
      <div className='rb-device'>
        <label>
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
          <>
            <button type='button' className='rb-btn' aria-pressed={rotated} aria-label={m.deviceRotate} title={m.deviceRotate} onClick={onRotate}>
              ↻
            </button>
            {box ? <span className='rb-device-scale'>{m.deviceScale(Math.round(box.scale * 100))}</span> : null}
            <button type='button' className='rb-btn' aria-expanded={about} aria-label={m.deviceAbout} title={m.deviceAbout} onClick={() => setAbout(!about)}>
              ⓘ
            </button>
          </>
        ) : null}
      </div>
      {device && about ? (
        <p className='rb-device-note' role='note'>
          {m.deviceNote}
        </p>
      ) : null}
      <div className='rb-device-view' ref={view} data-device={box ? device : undefined}>
        <div className='rb-device-page' style={box?.style}>
          {children}
        </div>
      </div>
    </>
  );
}
