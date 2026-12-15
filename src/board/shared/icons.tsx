import type { ReactNode } from 'react';

/** One 16 px stroke icon; decorative, the button that holds it carries the name. */
export function Icon({ path }: { path: ReactNode }) {
  return (
    <svg className='rb-ico' viewBox='0 0 16 16' aria-hidden='true'>
      {path}
    </svg>
  );
}

export const ICONS = {
  /** A wide sidebar: the divider sits far left. */
  wide: <path d='M2 3h12v10H2zM5.5 3v10' />,
  balanced: <path d='M2 3h12v10H2zM8 3v10' />,
  preview: <path d='M2 3h12v10H2zM10.5 3v10' />,
  collapse: <path d='M3.5 4l4 4-4 4M8.5 4l4 4-4 4' />,
  open: <path d='M12.5 4l-4 4 4 4M7.5 4l-4 4 4 4' />,
  check: <path d='M3 8.5l3.2 3.2L13 5' />,
  download: <path d='M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10' />,
  list: <path d='M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01' />,
  /** An outline with a stroke through it: take the highlights off the page. */
  outlineOff: <path d='M3 3h10v10H3zM2 14L14 2' strokeDasharray='2 1.6' />,
  upload: <path d='M8 11V3M4.5 6.5L8 3l3.5 3.5M3 13.5h10' />,
  trash: <path d='M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8h5.8l.6-8M7 7v3.5M9 7v3.5' />,
  textSize: <path d='M1.8 12L5 4l3.2 8M2.9 9.2h4.2M9.6 12l2.2-5 2.2 5M10.4 10.6h2.8' />,
  /** A globe: the language of the words of the board. living-docs-exempt — icon */
  language: <path d='M8 2a6 6 0 100 12A6 6 0 008 2zM2 8h12M8 2c-2.2 2-2.2 10 0 12M8 2c2.2 2 2.2 10 0 12' />,
  close: <path d='M4 4l8 8M12 4l-8 8' />,
  /** Three dots in a row: the handle that the menu is dragged by. */
  grip: <path d='M4 8h.01M8 8h.01M12 8h.01' />,
  chevronUp: <path d='M4.5 9.5L8 6l3.5 3.5' />,
  chevronDown: <path d='M4.5 6.5L8 10l3.5-3.5' />,
  arrowRight: <path d='M3 8h9.5M9 4.5L12.5 8 9 11.5' />
} as const;
