import { exportOf, type Problem, problemsOf } from '../core/answers';
import type { Answers, Round } from '../core/round-types';

import { en, type Messages } from './i18n/messages-en';

export const EXPORT = 'export';

export type Section = {
  id: string;
  label: string;
  /** What the header and the rail say next to the name. */
  count: string;
  /** Every item of the group is answered (the export: nothing blocks it and nothing is left). */
  done: boolean;
};

export function sectionsOf(round: Round, answers: Answers, m: Messages = en): Section[] {
  const groups = round.groups.map((group): Section => {
    const items = round.items.filter((item) => item.group === group.id);
    const answered = items.filter((item) => answers[item.id]).length;
    return {
      id: group.id,
      label: group.label,
      count: m.sectionCount(answered, items.length),
      done: answered === items.length
    };
  });
  const result = exportOf(round, answers);
  const left = round.items.filter((item) => !answers[item.id]).length;
  const count = !result.ok ? m.exportBlockedShort : left > 0 ? m.exportUnanswered(left) : m.exportReady;
  return [...groups, { id: EXPORT, label: m.exportLabel, count, done: result.ok && left === 0 }];
}

/** One line for the head of the sidebar when the export is refused; `null` when nothing blocks it. */
export function problemLine(problems: Problem[], m: Messages = en): string | null {
  if (problems.length === 0) {
    return null;
  }
  const parts = problems.map((problem) =>
    problem.kind === 'conflict' ? m.conflictPart(problem.items[0], problem.items[1]) : m.noteMissingPart(problem.items[0])
  );
  return m.exportBlocked(parts.join('; '));
}

/** The ids of the items whose answers conflict with an item's, by item id. */
export function conflictsOf(round: Round, answers: Answers): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  for (const problem of problemsOf(round, answers)) {
    if (problem.kind === 'conflict') {
      for (const id of problem.items) {
        found[id] = [...(found[id] ?? []), ...problem.items.filter((other) => other !== id)];
      }
    }
  }
  return found;
}
