import type { AnswersFile } from '../board/answers-file';
import type { Round } from '../core/round-types';

/** The text a person can search a decision by: the questions and their reasons, the labels of the options, and the notes they wrote. */
export function searchableText(round: Round, file: AnswersFile): string[] {
  return [
    ...round.items.flatMap((item) => [item.question, item.why ?? '', ...item.options.map((option) => option.label)]),
    ...file.answers.flatMap((entry) => [entry.label, entry.note])
  ].filter((text) => text.trim() !== '');
}

/** Whether `phrase` (case and surrounding spaces ignored) appears in any of the searchable text; an empty phrase matches. */
export function matches(round: Round, file: AnswersFile, phrase: string): boolean {
  const wanted = phrase.trim().toLowerCase();
  return wanted === '' || searchableText(round, file).some((text) => text.toLowerCase().includes(wanted));
}
