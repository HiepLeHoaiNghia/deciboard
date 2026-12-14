// living-docs-exempt — this repo has no docs/features; docs/board-help.md and the README describe the board.
import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';

import { useMessages } from '../i18n';

import { Grips, type Shown, type Size, SizeBoxes } from './responsive-size';

/** The devices the page can be laid out as: the size of the screen the page sees, in CSS pixels (the same sizes the browsers' own device lists use). */
export const DEVICES = {
  'iphone-se': { label: 'iPhone SE', width: 375, height: 667 },
  'iphone-13': { label: 'iPhone 13', width: 390, height: 664 },
  'pixel-7': { label: 'Pixel 7', width: 412, height: 839 },
  ipad: { label: 'iPad', width: 810, height: 1080 },
  laptop: { label: 'Laptop', width: 1280, height: 720 }
} as const;

export type DeviceId = keyof typeof DEVICES;

/** Which device the page is laid out as: a listed one, `'responsive'` (a size the person sets by dragging or typing), or `null` for the width and height of the stage itself (what the board always did). */
export type Device = DeviceId | 'responsive' | null;

/** What the person chose: the device, whether a listed one is held sideways, and the size of the responsive one. Kept by the stage so it lasts from item to item. */
export type DeviceChoice = {
  device: Device;
  rotated: boolean;
  size: Size;
  onDevice: (device: Device) => void;
  onRotate: () => void;
  onSize: (size: Size) => void;
};

/** The edge drawn round the page like the body of the device, in pixels on screen. */
export const BEZEL = 8;

const IDS = Object.keys(DEVICES) as DeviceId[];

const isDevice = (value: string): value is DeviceId | 'responsive' => value === 'responsive' || value in DEVICES;

/** The screen of a listed device: its own width and height, swapped when it is held sideways. */
export function screenOf(device: DeviceId, rotated: boolean): Size {
  const { width, height } = DEVICES[device];
  return rotated ? { width: height, height: width } : { width, height };
}

/** The screen the page is laid out at for a choice; none at the size of the stage. */
export function screenFor({ device, rotated, size }: Pick<DeviceChoice, 'device' | 'rotated' | 'size'>): Size | null {
  if (device === null) return null;
  return device === 'responsive' ? size : screenOf(device, rotated);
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
 * The box of a page of `screen` size in a stage `stage` wide, the scale it is drawn at, and where it is on screen: its own width and
 * height, scaled down (never up) to the width of the stage less the edge, and centred across it. The height is the device's, so a page
 * that fills "the screen" has the screen's height; a stage not tall enough scrolls. `--rb-bezel` is the edge in the page's own pixels,
 * so it is `BEZEL` on screen at any scale. None while the stage is not measured.
 */
export function pageBox(screen: Size, stage: { width: number }): { style: CSSProperties; scale: number; shown: Shown } | undefined {
  if (stage.width <= 0) return undefined;
  const room = Math.max(1, stage.width - 2 * BEZEL);
  const scale = Math.min(1, room / screen.width);
  const left = BEZEL + (room - screen.width * scale) / 2;
  const style = {
    width: screen.width,
    height: screen.height,
    left,
    top: BEZEL,
    transform: `scale(${scale})`,
    '--rb-bezel': `${BEZEL / scale}px`
  } as CSSProperties;
  return { style, scale, shown: { left, top: BEZEL, width: screen.width * scale, height: screen.height * scale } };
}

type Props = {
  choice: DeviceChoice;
  /** The frame, given by the caller so it keeps its own ref, address and load handler. It stays the same element whatever the device. */
  children: ReactNode;
};

/**
 * The page under review with a choice of device: the page is laid out at the width and height of a phone, a tablet or a laptop (sideways
 * if asked) or of a size the person drags or types, inside an edge like the body of the device, scaled to the width of the stage; "fit
 * the stage" is the width and height of the stage. The page itself is untouched: only the box around it changes.
 */
export function PageFrame({ choice, children }: Props) {
  const { device, onDevice, onRotate, onSize, size: custom } = choice;
  const m = useMessages();
  const view = useRef<HTMLDivElement | null>(null);
  const [about, setAbout] = useState(false);
  const stage = useSize(view, device !== null);
  const screen = screenFor(choice);
  const box = screen ? pageBox(screen, stage) : undefined;
  const responsive = device === 'responsive';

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
            <option value='responsive'>{m.deviceResponsive}</option>
          </select>
        </label>
        {responsive ? <SizeBoxes size={custom} onSize={onSize} /> : null}
        {device ? (
          <>
            <button
              type='button'
              className='rb-btn'
              aria-pressed={responsive ? false : choice.rotated}
              aria-label={m.deviceRotate}
              title={m.deviceRotate}
              onClick={responsive ? () => onSize({ width: custom.height, height: custom.width }) : onRotate}
            >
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
        {responsive && box ? <Grips shown={box.shown} scale={box.scale} size={custom} onSize={onSize} /> : null}
      </div>
    </>
  );
}
