import { type Answers, NONE, type Round } from './round-types';

/** Records an answer; a note already typed for the item stays. Returns a new object. */
export const answerItem = (answers: Answers, id: string, value: string, now: string): Answers => ({
  ...answers,
  [id]: { answer: value, note: answers[id]?.note ?? '', timestamp: now }
});

/** Records a note. A note typed before any choice counts as "no preference", as in the mockup. */
export const noteItem = (answers: Answers, id: string, note: string, now: string): Answers => ({
  ...answers,
  [id]: { answer: answers[id]?.answer ?? NONE, note, timestamp: now }
});

/** Takes the answer of an item back (the choice and its note). Returns a new object. */
export const clearItem = (answers: Answers, id: string): Answers => Object.fromEntries(Object.entries(answers).filter(([key]) => key !== id));

/** The label of the option an answer chose, or the round's no-preference wording. */
export function labelOf(round: Round, id: string, value: string): string {
  return (
    round.items.find((item) => item.id === id)?.options.find((option) => option.value === value)?.label ??
    round.noPreference
  );
}

export function progressOf(round: Round, answers: Answers) {
  const answered = round.items.filter((item) => answers[item.id]).length;
  const total = round.items.length;
  return { answered, total, text: `${answered} of ${total} answered` };
}

/** Why the export is refused: two answers that cannot both stand, or a change request with no note. */
export type Problem = { kind: 'conflict' | 'note'; items: string[]; message: string };

export function problemsOf(round: Round, answers: Answers): Problem[] {
  const conflicts = round.conflicts
    .filter(({ a, b }) => answers[a[0]]?.answer === a[1] && answers[b[0]]?.answer === b[1])
    .map(({ a, b, say }): Problem => ({
      kind: 'conflict',
      items: [a[0], b[0]],
      message: `${a[0]} = ${a[1]} and ${b[0]} = ${b[1]}: ${say} Change one of them.`
    }));
  const notes = round.items
    .filter((item) => item.options.some((option) => option.needsNote && option.value === answers[item.id]?.answer))
    .filter((item) => !answers[item.id].note.trim())
    .map((item): Problem => ({
      kind: 'note',
      items: [item.id],
      message: `${item.id} is “${labelOf(round, item.id, answers[item.id].answer)}” and has no note: say what to change.`
    }));
  return [...conflicts, ...notes];
}

export type ReviewExport = {
  round: string;
  answers: { round: string; item: string; answer: string; label: string; note: string; timestamp: string }[];
  unanswered: string[];
};

export type ExportResult = { ok: true; data: ReviewExport; json: string } | { ok: false; problems: Problem[] };

/** `review.json`: the answers in the order of the round, and the unanswered ids. Refused (no JSON at all) while a problem stands. */
export function exportOf(round: Round, answers: Answers): ExportResult {
  const problems = problemsOf(round, answers);
  if (problems.length > 0) {
    return { ok: false, problems };
  }
  const data: ReviewExport = {
    round: round.id,
    answers: round.items
      .filter((item) => answers[item.id])
      .map(({ id }) => ({
        round: round.id,
        item: id,
        answer: answers[id].answer,
        label: labelOf(round, id, answers[id].answer),
        note: answers[id].note,
        timestamp: answers[id].timestamp
      })),
    unanswered: round.items.filter((item) => !answers[item.id]).map((item) => item.id)
  };
  return { ok: true, data, json: JSON.stringify(data, null, 2) };
}
