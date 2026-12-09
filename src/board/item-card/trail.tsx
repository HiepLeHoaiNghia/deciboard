// living-docs-exempt — this repo has no docs/features; docs/audit-trail.md is updated in the same change.
import { NONE, type Item, type Round } from '../../core/round-types';
import type { TrailEntry } from '../../core/trail';
import { useMessages } from '../i18n';
import { Icon, ICONS } from '../shared';

/** `2026-11-10 09:05 UTC`: the time as the host wrote it, without the seconds and in no local zone. */
const utc = (at: string) => `${at.slice(0, 16).replace('T', ' ')} UTC`;
/** `11-10 09:05`: the same, shorter, for the line (the year and the zone are in its tooltip). */
const short = (at: string) => `${at.slice(5, 10)} ${at.slice(11, 16)}`;

/**
 * The changes of one answer. The latest is a row in sight: the option it was, an arrow, the option it is now (or "no answer"), and when;
 * the earlier ones are the same row, folded under "N earlier changes", newest first. A screen reader gets the whole sentence of each row.
 */
export function Trail({ round, item, trail }: { round: Round; item: Item; trail: TrailEntry[] }) {
  const m = useMessages();
  if (trail.length === 0) return null;
  const word = (value: string) => item.options.find((option) => option.value === value)?.label ?? (value === NONE ? round.noPreference : value);
  const sentence = (entry: TrailEntry) => (entry.to === null ? m.changedToNone(word(entry.from), utc(entry.at)) : m.changedFrom(word(entry.from), word(entry.to), utc(entry.at)));

  const row = (entry: TrailEntry, className: string) => (
    <div className={className} title={sentence(entry)}>
      <span className='rb-sr'>{sentence(entry)}</span>
      <span className='rb-chg-flow' aria-hidden='true'>
        <span className='rb-chip rb-chip-from' title={word(entry.from)}>
          {word(entry.from)}
        </span>
        <Icon path={ICONS.arrowRight} />
        {entry.to === null ? (
          <span className='rb-chip rb-chip-none'>{m.trailNone}</span>
        ) : (
          <span className='rb-chip rb-chip-to' title={word(entry.to)}>
            {word(entry.to)}
          </span>
        )}
      </span>
      <time className='rb-chg-at' dateTime={entry.at} aria-hidden='true'>
        {short(entry.at)}
      </time>
    </div>
  );

  const earlier = trail.slice(0, -1).reverse();
  return (
    <div className='rb-trail'>
      {row(trail[trail.length - 1], 'rb-chg rb-trail-latest')}
      {earlier.length > 0 ? (
        <details className='rb-trail-more'>
          <summary>
            <Icon path={ICONS.chevronDown} />
            {m.trailEarlier(earlier.length)}
          </summary>
          <ul aria-label={m.trailLabel}>
            {earlier.map((entry, at) => (
              <li key={`${entry.at}-${at}`}>{row(entry, 'rb-chg')}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
