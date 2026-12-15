import { randomBytes } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';

import { type AnswersFile, answersFileOf, changedOfFile, feedbackOfFile, fingerprintsOfFile, lifecycleOfFile, revisedOfFile, sanitizeAnswers, trailOfFile } from '../board/answers-file';
import type { Answers, Round } from '../core/round-types';

import { renameWithRetry } from './rename-retry'; // living-docs-exempt — issue #43

/** The answers a file holds exactly as saved, whatever the options of the round are now (`readAnswersFile` drops the ones whose option is gone). */
export async function readSavedAnswers(path: string, round: Round): Promise<Answers> {
  try {
    const saved = JSON.parse(await readFile(path, 'utf8')) as { round?: unknown; answers?: unknown };
    if (saved.round !== round.id || !Array.isArray(saved.answers)) return {};
    return Object.fromEntries(
      (saved.answers as { item?: unknown; answer?: unknown; note?: unknown; timestamp?: unknown }[]).flatMap((entry) =>
        typeof entry?.item === 'string' && typeof entry.answer === 'string' ? [[entry.item, { answer: entry.answer, note: typeof entry.note === 'string' ? entry.note : '', timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : '' }] as const] : []
      )
    );
  } catch {
    return {};
  }
}

/** `r3.json` → `r3.answers.json`, next to the round file. */
export const answersPathOf = (roundPath: string): string => `${roundPath.replace(/\.json$/i, '')}.answers.json`;

/** Writes a temp file in the same folder, then renames it over the target: a reader never sees half a file. On Windows the rename can find the target busy (read at that moment by the poll of `open --wait`), so it is tried again a few times (`rename-retry.ts`, issue #43). */
export async function writeAnswersFile(path: string, file: AnswersFile): Promise<void> {
  const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    await writeFile(temp, `${JSON.stringify(file, null, 2)}\n`);
    await renameWithRetry(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** What the file holds for this round; a missing, broken or other round's file reads as "nothing answered yet" (and is not written). */
export async function readAnswersFile(path: string, round: Round): Promise<AnswersFile> {
  try {
    const saved = JSON.parse(await readFile(path, 'utf8')) as {
      round?: unknown;
      updatedAt?: unknown;
      answers?: unknown;
      submitted?: unknown;
    };
    if (saved.round === round.id && Array.isArray(saved.answers)) {
      const answers = sanitizeAnswers(
        round,
        Object.fromEntries(
          (saved.answers as { item: string }[])
            .filter((entry) => typeof entry?.item === 'string')
            .map((entry) => [entry.item, entry])
        )
      );
      return answersFileOf(round, answers, typeof saved.updatedAt === 'string' ? saved.updatedAt : null, {
        feedback: feedbackOfFile(round, saved),
        revised: revisedOfFile(round, saved),
        history: trailOfFile(round, saved),
        changed: changedOfFile(round, saved),
        fingerprints: fingerprintsOfFile(round, saved),
        lifecycle: lifecycleOfFile(round, saved),
        // A file from before Submit existed has no flag: it counts as submitted, so an old answered round is still answered.
        submitted: saved.submitted !== false
      });
    }
  } catch {
    // no file yet, or one that is not JSON: the board starts empty and the next change writes a good file
  }
  return answersFileOf(round, {}, null, { submitted: false });
}
