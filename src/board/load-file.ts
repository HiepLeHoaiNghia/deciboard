import type { Answers, Round } from '../core/round-types';

import { answersOfFile } from './answers-file';
import { en, type Messages } from './i18n/messages-en';

export type Loaded = { ok: true; answers: Answers; message: string } | { ok: false; message: string };

/** What a file of answers (`<round>.answers.json`, `review.json`) holds for this round, or why it cannot be loaded. */
export function loadedFrom(round: Round, text: string, name: string, m: Messages = en): Loaded {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { ok: false, message: m.loadNotJson(name) };
  }
  const id = (file as { round?: unknown } | null)?.round;
  if (id !== round.id) {
    const message = typeof id === 'string' ? m.loadOtherRound(name, id, round.id) : m.loadNoRound(name, round.id);
    return { ok: false, message };
  }
  const answers = answersOfFile(round, file);
  const count = Object.keys(answers).length;
  return count === 0
    ? { ok: false, message: m.loadNoMatch(name, round.id) }
    : { ok: true, answers, message: m.loaded(count, name) };
}

/** The text of a file the person picked (FileReader: it works in every browser and in jsdom). */
export const readText = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.readAsText(file);
  });
