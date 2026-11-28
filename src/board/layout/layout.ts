/** Shares of the window, as in the approved mockup: wide review panel, balanced (default), wide preview. */
export const PRESETS = { wide: 0.55, balanced: 0.35, preview: 0.22 } as const;
export type Preset = keyof typeof PRESETS;

export const MIN_WIDTH = 320;
export const STEP = 40;
/** The page under review always keeps this much room. */
const KEEP_FOR_PAGE = 300;

export type Layout = { open: boolean; preset: Preset; px: number | null; sections: string[]; help: boolean };

const maxWidth = (total: number) => Math.max(MIN_WIDTH, total - KEEP_FOR_PAGE);

export const clampWidth = (px: number, total: number): number =>
  Math.round(Math.min(maxWidth(total), Math.max(MIN_WIDTH, px)));

export const presetWidth = (preset: Preset, total: number): number => clampWidth(PRESETS[preset] * total, total);

/** A dragged width wins over the preset. */
export const widthOf = (layout: Pick<Layout, 'preset' | 'px'>, total: number): number =>
  layout.px === null ? presetWidth(layout.preset, total) : clampWidth(layout.px, total);

/** While a diagram compare is open the sidebar takes at most the share of the "wide page" preset; it is never made wider than the person has it. */
export const compareWidth = (width: number, total: number): number => Math.min(width, presetWidth('preview', total));

/** The width after a key on the divider (the arrows grow the sidebar to the left), or `null` for a key that does nothing. */
export function moveWidth(current: number, key: string, total: number): number | null {
  const next: Record<string, number> = {
    ArrowLeft: current + STEP,
    ArrowRight: current - STEP,
    Home: MIN_WIDTH,
    End: maxWidth(total)
  };
  return key in next ? clampWidth(next[key], total) : null;
}

const keyOf = (roundId: string) => `review-board-layout-${roundId}`;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What the last visit left: open or collapsed, the width, the open sections. A first visit is open, balanced, first section open. */
export function loadLayout(storage: Store | null, roundId: string, sections: string[]): Layout {
  const first: Layout = { open: true, preset: 'balanced', px: null, sections: sections.slice(0, 1), help: false };
  try {
    const saved: unknown = JSON.parse(storage?.getItem(keyOf(roundId)) ?? 'null');
    if (typeof saved !== 'object' || saved === null) {
      return first;
    }
    const { open, preset, px, sections: openIds, help } = saved as Record<string, unknown>;
    return {
      open: typeof open === 'boolean' ? open : first.open,
      preset: typeof preset === 'string' && preset in PRESETS ? (preset as Preset) : first.preset,
      px: typeof px === 'number' ? px : null,
      sections: Array.isArray(openIds)
        ? openIds.filter((id): id is string => sections.includes(id as string))
        : first.sections,
      help: typeof help === 'boolean' ? help : first.help
    };
  } catch {
    return first;
  }
}

export function saveLayout(storage: Store | null, roundId: string, layout: Layout): void {
  try {
    storage?.setItem(keyOf(roundId), JSON.stringify(layout));
  } catch {
    // A blocked storage only means the next visit starts from the defaults.
  }
}
