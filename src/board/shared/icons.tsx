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
  list: <path d='M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01' />
} as const;
