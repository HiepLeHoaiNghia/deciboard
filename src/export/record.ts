// Pure: no node module, so the board in the browser and the command line build the same record.
import { problemsOf } from '../core/answers';
import { type Answers, NONE, type Round } from '../core/round-types';

import { type Labels, labelsFor } from './labels';

export type RecordStatus = 'answered' | 'in-progress' | 'revision-requested';

export interface RecordOption {
  value: string;
  label: string;
  chosen: boolean;
  recommended: boolean;
}

export interface RecordItem {
  id: string;
  group: { id: string; label: string };
  question: string;
  why?: string;
  options: RecordOption[];
  answered: boolean;
  /** The wording of "no preference", when that is what the person chose. */
  noPreference?: string;
  note: string;
  answeredAt?: string;
  /** The source of the diagram of the chosen option, else of the item. */
  diagram?: string;
}

export interface DecisionRecord {
  title: string;
  language: 'en' | 'vi';
  labels: Labels;
  header: { project?: string; branch?: string; agent?: string; ticket?: string; createdAt?: string };
  status: RecordStatus;
  section?: { id: string; label: string };
  answered: number;
  total: number;
  /** The scope still has something unanswered, or answers that cannot stand, or a revision was asked for. */
  incomplete: boolean;
  unanswered: string[];
  items: RecordItem[];
}

export interface BuildInput {
  round: Round;
  answers: Answers;
  status: RecordStatus;
  /** A group id: only its items. */
  section?: string;
}

/** The record of a round, or of one of its groups, from the answers given so far. A group that is not in the round is an error that names the groups. */
export function buildRecord({ round, answers, status, section }: BuildInput): DecisionRecord {
  const group = section === undefined ? undefined : round.groups.find((candidate) => candidate.id === section);
  if (section !== undefined && !group) {
    throw new Error(`There is no section "${section}" in this round. The sections are: ${round.groups.map((candidate) => candidate.id).join(', ')}.`);
  }
  const labelOfGroup = (id: string) => round.groups.find((candidate) => candidate.id === id)?.label ?? id;
  const inScope = round.items.filter((item) => section === undefined || item.group === section);
  const items = inScope.map((item): RecordItem => {
    const answer = answers[item.id];
    const chosen = item.options.find((option) => option.value === answer?.answer);
    return {
      id: item.id,
      group: { id: item.group, label: labelOfGroup(item.group) },
      question: item.question,
      ...(item.why ? { why: item.why } : {}),
      options: item.options.map((option) => ({ value: option.value, label: option.label, chosen: option.value === answer?.answer, recommended: Boolean(option.recommended) })),
      answered: Boolean(answer),
      ...(answer?.answer === NONE ? { noPreference: round.noPreference } : {}),
      note: answer?.note ?? '',
      ...(answer ? { answeredAt: answer.timestamp } : {}),
      ...((chosen?.diagram ?? item.diagram) ? { diagram: chosen?.diagram ?? item.diagram } : {})
    };
  });
  const ids = new Set(inScope.map((item) => item.id));
  const unanswered = items.filter((item) => !item.answered).map((item) => item.id);
  const issues = problemsOf(round, answers).some((problem) => problem.items.some((id) => ids.has(id)));
  const language = round.language ?? 'en';
  return {
    title: round.title,
    language,
    labels: labelsFor(language),
    header: { ...round.meta },
    status,
    ...(group ? { section: { id: group.id, label: group.label } } : {}),
    answered: items.length - unanswered.length,
    total: items.length,
    incomplete: unanswered.length > 0 || issues || status === 'revision-requested',
    unanswered,
    items
  };
}
