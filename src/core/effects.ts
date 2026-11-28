import type { Mark, ReviewEffects, ShowMark } from './protocol';
import { type Answers, NONE, type Round } from './round-types';

/**
 * The effects of the answers, by effect key (`O5` → `longest`). An item with no answer, or "no preference", has no key: the page
 * keeps what it shows without the panel. A change answer also carries its note.
 */
export function effectsOf(round: Round, answers: Answers): ReviewEffects {
  const effects: ReviewEffects = { fx: {}, notes: {} };
  for (const item of round.items) {
    const given = answers[item.id];
    if (!given || given.answer === NONE) {
      continue;
    }
    if (item.effect) {
      effects.fx[item.effect] = given.answer;
      if (item.options.some((option) => option.needsNote && option.value === given.answer)) {
        effects.notes[item.effect] = given.note.trim();
      }
    }
  }
  return effects;
}

const WORD: Record<Mark['kind'], string> = {
  approve: 'proposed',
  reject: 'today (rejected)',
  change: 'change requested'
};
const NOTE_MAX = 48;

const kindOf = (answer: string | undefined): Mark['kind'] =>
  answer === 'reject' || answer === 'change' ? answer : 'approve';

/**
 * What the preview outlines: every highlighted component, and every component with a change request (its label carries the
 * note), plus the one item Show me points at. A label reads `Tabs: proposed`, `Tabs: today (rejected)` or
 * `Tabs: change requested — the note`.
 */
export function marksOf(
  round: Round,
  answers: Answers,
  highlights: readonly string[],
  showId: string | null
): { show: ShowMark | null; marks: Mark[] } {
  const marks = round.items.flatMap((item): Mark[] => {
    const kind = kindOf(answers[item.id]?.answer);
    if (!item.highlight || !(highlights.includes(item.id) || kind === 'change')) {
      return [];
    }
    const note = (answers[item.id]?.note ?? '').trim();
    const shown = note.length > NOTE_MAX ? `${note.slice(0, NOTE_MAX - 1)}…` : note;
    const text = `${item.highlight.label}: ${WORD[kind]}${kind === 'change' && note ? ` — ${shown}` : ''}`;
    return [{ id: item.id, selector: item.highlight.selector, text, short: item.highlight.label, kind }];
  });
  const target = round.items.find((item) => item.id === showId);
  const show = target && target.target
    ? {
        id: target.id,
        selector: target.target,
        text: `Decision ${target.id} is about this`,
        short: `Decision ${target.id}`
      }
    : null;
  return { show, marks };
}
