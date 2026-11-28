import type { AnswersFile } from '../board/answers-file';
import type { Round } from '../core/round-types';
import type { History } from '../history/history';
import { projectOf } from '../registry/project';

/**
 * Called after the answers file was written. When the round is answered, or answered again with other answers, the history keeps it
 * (`recordAnswered` writes nothing otherwise). The project is the round's `meta.project`, else its `meta.repo`, else the folder of
 * the checkout it lies in. A failure is one line on stderr: the answers are already safe in their file.
 */
export function keepDecision(history: History | undefined, round: Round, roundPath: string, file: AnswersFile, now: string): void {
  if (!history) return;
  try {
    const project = round.meta?.project ?? round.meta?.repo ?? projectOf(roundPath).name;
    history.recordAnswered({ round, file, project, now });
  } catch (error) {
    process.stderr.write(`deciboard: the decision was saved but not added to the history (${error instanceof Error ? error.message : String(error)}).\n`);
  }
}
