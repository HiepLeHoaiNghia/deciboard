// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { Round } from '../../core/round-types';
import { type AnswersFile, answersFileOf, answersOfFile } from '../answers-file';
import { fileFromSave, type SaveBody } from '../save-file';

/** Where the answers are kept between visits: the browser's own storage, or nothing when it has none. */
export type Keep = { read: () => string | null; write: (text: string) => void };

/** What the person sends back: the last thing the board saved, with the round it belongs to. `deciboard receive` applies it with the host's own rules. */
export type Reply = { deciboard: 'reply'; version: 1; round: string; title: string; savedAt: string; body: SaveBody };

const EMPTY = (round: Round): AnswersFile => answersFileOf(round, {}, null, { submitted: false });

/**
 * What the board asks of its host, answered inside the page with no server. The rules of a save are the host's (`fileFromSave`), so a board
 * opened from a file behaves like one served by `deciboard open`; only the places differ: the answers stay in this browser, and the person
 * sends a file back instead of the host writing one.
 */
export function createStandaloneHost(round: Round, keep: Keep, now: () => string = () => new Date().toISOString()) {
  type Kept = { file: AnswersFile; body: SaveBody; savedAt: string };
  const restore = (): Kept | undefined => {
    try {
      const kept = JSON.parse(keep.read() ?? 'null') as Partial<Kept> | null;
      const file = kept?.file;
      if (file && file.round === round.id && Array.isArray(file.answers) && kept.body && typeof kept.savedAt === 'string') return { file, body: kept.body, savedAt: kept.savedAt };
    } catch {
      // nothing kept, or text that is not ours: the board starts empty
    }
    return undefined;
  };
  let current = restore();
  return {
    round: (): Round => round,
    config: () => ({ round: round.id, title: round.title, mode: 'standalone', frame: '', target: '', answersFile: 'this browser', roundPath: '', answersPath: '', pageScript: false, watch: false }),
    answers: (): AnswersFile => current?.file ?? EMPTY(round),
    save: (body: SaveBody): AnswersFile => {
      const at = now();
      const file = fileFromSave(round, current?.file ?? EMPTY(round), body, at);
      // A board that cannot change a sent round keeps its body: the file it holds is the one that counts.
      current = { file, body: file === current?.file ? current.body : body, savedAt: at };
      try {
        keep.write(JSON.stringify(current));
      } catch {
        // storage full or refused: the reply file can still be downloaded from what is in memory
      }
      return file;
    },
    /** The person pressed Submit and the round is complete (or its change requests were sent). */
    submitted: (): boolean => current !== undefined && current.file.submitted === true && current.file.status !== 'in-progress',
    /** The reply to send back, or `undefined` while nothing was answered. */
    reply: (): Reply | undefined => {
      if (!current) return undefined;
      const given = Object.keys(answersOfFile(round, current.file)).length + (current.file.feedback?.length ?? 0);
      return given > 0 ? { deciboard: 'reply', version: 1, round: round.id, title: round.title, savedAt: current.savedAt, body: current.body } : undefined;
    }
  };
}
