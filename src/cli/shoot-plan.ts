// living-docs-exempt — this repo has no docs/features; docs/page-device.md is updated in the same change. plan-exempt — issue 39
import type { Item, Option, Round } from '../core/round-types';

/** One picture to take: an option of a `ui` item that changes the page, and the name of the file it is saved under. */
export type ShotPlan = { item: Item; option: Option; file: string };

const safe = (text: string): string => text.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '').slice(0, 50) || 'x';

/** The options to take a picture of: those of a `ui` item that have `ops`, each with a file name `ITEM--OPTION.png` (a number added when two names would be the same). */
export function planShots(round: Round): ShotPlan[] {
  const used: Record<string, number> = {};
  return round.items
    .filter((item) => item.kind === 'ui')
    .flatMap((item) =>
      item.options
        .filter((option) => (option.ops?.length ?? 0) > 0)
        .map((option) => {
          const stem = `${safe(item.id)}--${safe(option.value)}`;
          used[stem] = (used[stem] ?? 0) + 1;
          return { item, option, file: `${used[stem] > 1 ? `${stem}-${used[stem]}` : stem}.png` };
        })
    );
}

/** What is read of a round file as it is written, before the defaults of the schema: only what `attachShots` touches. */
type RawRound = { items?: Array<{ id?: unknown; options?: Array<{ value?: unknown; preview?: Record<string, unknown> }> }> };

/**
 * The round file with `preview.image` set to the picture of each option that has one, and nothing else changed (the file is read as it is
 * written, not through the schema, so no default is added). Another part of an existing `preview` stays.
 */
export function attachShots(raw: RawRound, shots: ReadonlyArray<{ item: string; option: string; file: string }>): RawRound {
  const items = (raw.items ?? []).map((item) => ({
    ...item,
    options: (item.options ?? []).map((option) => {
      const shot = shots.find((entry) => entry.item === item.id && entry.option === option.value);
      return shot ? { ...option, preview: { ...(option.preview ?? {}), image: `/__rb/shots/${shot.file}` } } : option;
    })
  }));
  return { ...raw, items };
}
