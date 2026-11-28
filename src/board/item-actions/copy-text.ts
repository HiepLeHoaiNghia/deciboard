import { labelOf } from '../../core/answers';
import type { Answer, Item, Round } from '../../core/round-types';
import { NONE } from '../../core/round-types';
import { type Messages, messagesFor } from '../i18n';

export type CopyInput = {
  round: Round;
  item: Item;
  /** What the person has answered for this item, if anything. */
  answer: Answer | undefined;
  reasons: string[];
  note: string;
  /** Where the round file and its answers file are, as the agent can open them. */
  paths: { round: string; answers: string };
  /** The words of the language of the round; English when none is given. */
  m?: Messages;
};

/**
 * A prompt for any agent: which round and item, what the person answered, why it is unclear, and the instruction to change that item
 * only. The agent answers by presenting the round again with `deciboard ask`.
 */
export function copyTextFor({ round, item, answer, reasons, note, paths, m = messagesFor() }: CopyInput): string {
  const chosen = answer ? (answer.answer === NONE ? round.noPreference : labelOf(round, item.id, answer.answer)) : null;
  return [
    m.copyTitle(item.id),
    '',
    m.copyRound(round.id, round.title),
    m.copyAnswersFile(paths.answers),
    m.copyItem(item.id, item.question),
    m.copyCurrent(chosen === null ? m.copyNoAnswer : chosen),
    m.copyWhy(reasons.length > 0 ? reasons.join('; ') : m.copyNoReason),
    m.copyNote(note.trim() === '' ? m.copyNoNote : note.trim()),
    '',
    m.copyInstruction(item.id, paths.round)
  ].join('\n');
}
