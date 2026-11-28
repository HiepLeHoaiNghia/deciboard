import { NONE } from '../core/round-types';

import type { Revision } from './history';

/** One decision record as Markdown: the round, then every item with the answer chosen, the note and the reason. */
export function decisionRecord({ record, revision, round, answers }: Revision): string {
  const byItem = new Map(answers.answers.map((entry) => [entry.item, entry]));
  const lines = [
    `# ${round.title}`,
    '',
    `Project: ${record.project} · Round: ${round.id} · Answered: ${answers.updatedAt?.slice(0, 10) ?? record.date} · Revision ${revision} of ${record.revisions} · Id: ${record.id}`
  ];
  for (const item of round.items) {
    const entry = byItem.get(item.id);
    const chosen = entry ? (entry.answer === NONE ? round.noPreference : (item.options.find((option) => option.value === entry.answer)?.label ?? entry.label)) : null;
    lines.push('', `## ${item.id} · ${item.question}`, `Answer: ${chosen ?? 'not answered'}`);
    if (entry?.note) lines.push(`Note: ${entry.note}`);
    if (item.why) lines.push(`Why: ${item.why}`);
    lines.push(`Options: ${item.options.map((option) => option.label).join('; ')}`);
  }
  return `${lines.join('\n')}\n`;
}
