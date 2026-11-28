import { SUMMARY_LIMIT } from '../../core/round-lint';

export { SUMMARY_LIMIT };

export type Summary = {
  /** The line shown under the question, or `null` when the item has nothing to say. */
  text: string | null;
  /** What `Show more` reveals (the rest of `why`), or `null` when the line is all there is. */
  more: string | null;
};

/** Where the first sentence ends: a full stop, question mark or exclamation mark followed by a space or the end of the text. */
const END = /[.!?](?=\s|$)/;

/**
 * The summary of an item: its own `summary`, else the first sentence of `why` cut at {@link SUMMARY_LIMIT} characters (at a space, with
 * an ellipsis). The rest of `why` is returned whole, so no word is lost: shown text without the ellipsis, a space and `more` is `why`.
 */
export function summaryOf(item: { summary?: string; why?: string }): Summary {
  if (item.summary?.trim()) return { text: item.summary.trim(), more: null };
  const why = item.why?.trim();
  if (!why) return { text: null, more: null };

  const end = END.exec(why);
  const sentenceEnd = end ? end.index + 1 : why.length;
  if (sentenceEnd <= SUMMARY_LIMIT) {
    const rest = why.slice(sentenceEnd).trim();
    return { text: why.slice(0, sentenceEnd), more: rest === '' ? null : rest };
  }
  const room = why.slice(0, SUMMARY_LIMIT - 1);
  const space = room.lastIndexOf(' ');
  const cut = space > 0 ? space : room.length;
  return { text: `${why.slice(0, cut)}…`, more: why.slice(cut).trim() };
}
