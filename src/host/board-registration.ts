import type { AnswersFile } from '../board/answers-file';
import type { Round } from '../core/round-types';
import { projectOf } from '../registry/project';
import type { Registry } from '../registry/registry';

export interface Registration {
  /** Called after the answers file was written. */
  update: (file: Pick<AnswersFile, 'status' | 'answers'>) => void;
  /** Called when the board closes. */
  close: () => void;
}

export interface RegistrationOptions {
  registry: Registry;
  id: string;
  round: Round;
  roundPath: string;
  port: number;
  url: string;
}

/** Writes the board into the registry and returns what keeps it current. A board that is killed writes nothing more; the registry sees that from its process id.
 * The registry is a convenience: if it cannot be written (a folder the system denies, a full disk) the board runs without it, never the other way round. */
export function registerBoard({ registry, id, round, roundPath, port, url }: RegistrationOptions): Registration {
  const total = round.items.length;
  const now = Date.now();
  const attempt = (work: () => void): void => {
    try {
      work();
    } catch {
      // not listed in the hub; the board itself is unaffected
    }
  };
  attempt(() =>
    registry.register({
      id,
      roundId: round.id,
      title: round.title,
      project: projectOf(roundPath).root,
      roundPath,
      pid: process.pid,
      port,
      url,
      startedAt: now,
      updatedAt: now,
      answered: 0,
      total
    })
  );
  return {
    // "answered" is the board's own verdict: every item answered and none in conflict; otherwise at most all but one are counted
    update: (file) =>
      attempt(() => registry.update(id, { answered: file.status === 'answered' ? total : Math.min(file.answers.length, Math.max(total - 1, 0)), total, updatedAt: Date.now() })),
    close: () => attempt(() => registry.unregister(id))
  };
}
