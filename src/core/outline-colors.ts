/** The inner ring of the outline and the label text: white. With the hairline below it always gives one ring with 3:1 or more. */
export const RING_LIGHT = '#ffffff';

/** The hairline outside the accent ring: near-black (luminance 0.0056). White and this cover every background at 3:1 or more. */
export const RING_DARK = '#111111';

/** The accent of the outline when the round names none: 6.4:1 against the white label text. */
export const DEFAULT_ACCENT = '#0b57d0';

/** The accents of a mark that is rejected or has a change requested (Storybook adapter); each has 4.5:1 or more against white. */
export const KIND_ACCENT = { reject: '#b3261e', change: '#8a5300' } as const;
