import { type Answers, NONE, type Round } from '../core/round-types';

/** A different URL, state or picture for the frame; `itemId` is the item whose answer asked for it. */
export type FramePreview = { itemId: string; url?: string; state?: string; image?: string };

/** The preview of the most recently chosen option that has one, or `null` while the page itself is what to show. */
export function previewOf(round: Round, answers: Answers): FramePreview | null {
  let best: { at: number; preview: FramePreview } | null = null;
  for (const item of round.items) {
    const given = answers[item.id];
    const preview = item.options.find((option) => option.value === given?.answer)?.preview;
    if (!given || !(preview?.url || preview?.state || preview?.image)) {
      continue;
    }
    const at = Date.parse(given.timestamp);
    if (!best || at > best.at) {
      best = { at, preview: { itemId: item.id, ...preview } };
    }
  }
  return best?.preview ?? null;
}

/**
 * What the frame shows after the answers change from `before` to `after`. "No preference" is no answer: when the only answers that
 * changed became "no preference" (or a note made one), the frame stays as it is; any real answer takes the preview of the answers.
 */
export function nextPreview(
  round: Round,
  before: Answers,
  after: Answers,
  shown: FramePreview | null
): FramePreview | null {
  const changed = Object.keys(after).filter((id) => after[id]?.answer !== before[id]?.answer);
  return changed.length > 0 && changed.every((id) => after[id].answer === NONE) ? shown : previewOf(round, after);
}
