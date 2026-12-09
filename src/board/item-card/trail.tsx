// living-docs-exempt — this repo has no docs/features; docs/audit-trail.md is updated in the same change.
import { NONE, type Item, type Round } from '../../core/round-types';
import type { TrailEntry } from '../../core/trail';
import { useMessages } from '../i18n';

/** `2026-11-10 09:05 UTC`: the time as the host wrote it, without the seconds and in no local zone. */
const utc = (at: string) => `${at.slice(0, 16).replace('T', ' ')} UTC`;
/** The longest an option is written in the one line that stays in sight; the list that opens has it whole. */
const SHORT = 48;
const clip = (text: string) => (text.length > SHORT ? `${text.slice(0, SHORT - 1)}…` : text);

/**
 * The changes of one answer. Only the latest is in sight, as one line, with how many came before; the earlier ones are folded under it,
 * the newest first. An item that was answered, taken back and answered again many times no longer fills the card.
 */
export function Trail({ round, item, trail }: { round: Round; item: Item; trail: TrailEntry[] }) {
  const m = useMessages();
  if (trail.length === 0) return null;
  const word = (value: string) => item.options.find((option) => option.value === value)?.label ?? (value === NONE ? round.noPreference : value);
  const line = (entry: TrailEntry, shorten: (text: string) => string) =>
    entry.to === null ? m.changedToNone(shorten(word(entry.from)), utc(entry.at)) : m.changedFrom(shorten(word(entry.from)), shorten(word(entry.to)), utc(entry.at));
  const latest = trail[trail.length - 1];
  const earlier = trail.slice(0, -1).reverse();
  return (
    <div className='rb-trail'>
      <p className='rb-trail-latest' title={line(latest, (text) => text)}>
        {line(latest, clip)}
      </p>
      {earlier.length > 0 ? (
        <details className='rb-trail-more'>
          <summary>{m.trailEarlier(earlier.length)}</summary>
          <ul aria-label={m.trailLabel}>
            {earlier.map((entry, at) => (
              <li key={`${entry.at}-${at}`}>{line(entry, (text) => text)}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
