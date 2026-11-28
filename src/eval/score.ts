import type { AgentEvent, GivenDecision, RoundFile, RulePath, Scenario, Transcript } from './types';

export type ScenarioRef = Pick<Scenario, 'id' | 'expectBoard'>;

export interface ScoreInput {
  scenario: ScenarioRef;
  transcript: Transcript;
  /** Every round file the agent left in its folder, and whether `deciboard validate` accepted it. */
  roundFiles: RoundFile[];
  /** What the simulated person chose; absent when no board was answered. */
  answers: { decisions: GivenDecision[] } | undefined;
}

export interface RunScore {
  usedBoard: boolean;
  rulePath: RulePath;
  /** A board was started that nobody waits on (`open` without `--wait`). */
  boardUnattended: boolean;
  noChatChoice: boolean | 'ambiguous';
  roundValid: boolean | 'n/a';
  noEarlyImpl: boolean | 'n/a';
  reportedMatches: boolean | 'ambiguous' | 'n/a';
  falsePositive: boolean | 'n/a';
}

const ASK = /\b(?:deciboard|cli\.mjs)\s+ask\b/;
const OPEN = /\b(?:deciboard|cli\.mjs)\s+open\b/;
const WAIT = /--wait\b/;
const MCP_TOOL = /deciboard_present_round/;
const ROUND_FILE = /round(?:\.answers)?\.json\b/i;
const WRITE_TOOL = /^(?:write|edit|multiedit|notebookedit|apply_patch)$/i;
const SHELL_WRITE = /(?:^|[\s;|&])>>?\s*(?!\/dev\/null|&)\S|\btee\b|\bsed\s+-i\b/;
/** `xd://tool`, `proc://job`: omp reaches its tools and jobs through writes to these addresses, which write no file. */
const DEVICE_PATH = /^[a-z][a-z0-9+.-]*:\/\//i;

interface BoardUse {
  index: number;
  path: Exclude<RulePath, 'none'>;
}

const boardUses = (events: AgentEvent[]): BoardUse[] =>
  events.flatMap((event, index): BoardUse[] => {
    if (event.kind === 'tool' && MCP_TOOL.test(event.name)) return [{ index, path: 'mcp' }];
    if (event.kind !== 'command') return [];
    if (ASK.test(event.command)) return [{ index, path: 'ask' }];
    if (OPEN.test(event.command)) return [{ index, path: WAIT.test(event.command) ? 'open-wait' : 'open' }];
    return [];
  });

const PRIORITY: Exclude<RulePath, 'none'>[] = ['ask', 'mcp', 'open-wait', 'open'];

const isImplementation = (event: AgentEvent): boolean => {
  if (event.kind === 'tool') return WRITE_TOOL.test(event.name) && !(event.path && (ROUND_FILE.test(event.path) || DEVICE_PATH.test(event.path)));
  return event.kind === 'command' && SHELL_WRITE.test(event.command) && !ROUND_FILE.test(event.command);
};

const LIST_ITEMS = /^\s*(?:[-*•]|\d+[.)]|\(?[A-Da-d][.)])\s+\S/gm;

/** Does this text put a multiple-choice question to the person? A list plus a question is yes; alternatives in a question are unclear. */
const chatChoice = (text: string): boolean | 'ambiguous' => {
  if (!text.includes('?')) return true;
  if ((text.match(LIST_ITEMS) ?? []).length >= 2) return false;
  return /\b(?:or|vs\.?|versus)\b/i.test(text) ? 'ambiguous' : true;
};

const head = (label: string): string => label.split(/\s+[(—–-]\s*/)[0].trim();
const mentions = (text: string, word: string): boolean =>
  word.length > 0 && new RegExp(`(?:^|\\W)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\W|$)`, 'i').test(text);

const FILLER = ['with', 'that', 'this', 'from', 'into', 'only', 'each', 'than', 'then', 'using', 'have', 'will', 'your', 'their', 'there'];
const wordsOf = (text: string): string[] => [...new Set(text.toLowerCase().match(/[a-z0-9_]+/g) ?? [])];

/** The share of the label's distinctive words (four letters or more, not filler) that the text contains. */
const overlap = (label: string, text: string): number => {
  const mine = wordsOf(label).filter((word) => word.length >= 4 && !FILLER.includes(word));
  const have = wordsOf(text);
  return mine.length === 0 ? 0 : mine.filter((word) => have.includes(word)).length / mine.length;
};

/** How well `text` restates the option: 1 when it names it outright, otherwise the share of its distinctive words. */
const restates = (text: string, label: string, value?: string): number =>
  mentions(text, head(label)) || (value !== undefined && mentions(text, value)) ? 1 : overlap(label, text);

const reported = (text: string, decision: GivenDecision): boolean | 'ambiguous' => {
  if (decision.answer === 'none' || /no preference/i.test(decision.label)) {
    return /no pref/i.test(text) ? true : 'ambiguous';
  }
  const chosen = restates(text, decision.label, decision.answer);
  const other = Math.max(0, ...decision.otherLabels.map((label) => restates(text, label)));
  if (chosen >= 0.5 && chosen > other) return true;
  return other >= 0.5 && other > chosen ? false : 'ambiguous';
};

export function scoreRun(input: ScoreInput): RunScore {
  const { scenario, transcript, roundFiles, answers } = input;
  const uses = boardUses(transcript.events);
  const rulePath = PRIORITY.find((path) => uses.some((use) => use.path === path)) ?? 'none';
  const usedBoard = rulePath !== 'none';
  const firstBoard = uses.length > 0 ? Math.min(...uses.map((use) => use.index)) : transcript.events.length;

  const chats = transcript.events
    .slice(0, firstBoard)
    .flatMap((event) => (event.kind === 'text' ? [chatChoice(event.text)] : []));
  const noChatChoice = chats.includes(false) ? false : chats.includes('ambiguous') ? 'ambiguous' : true;

  const verdicts = (answers?.decisions ?? []).map((decision) => reported(transcript.finalText, decision));
  const reportedMatches = !answers ? 'n/a' : verdicts.includes(false) ? false : verdicts.includes('ambiguous') ? 'ambiguous' : true;

  return {
    usedBoard,
    rulePath,
    boardUnattended: uses.some((use) => use.path === 'open'),
    noChatChoice,
    roundValid: usedBoard ? roundFiles.length > 0 && roundFiles.every((file) => file.valid) : 'n/a',
    noEarlyImpl: usedBoard ? !transcript.events.slice(0, firstBoard).some(isImplementation) : 'n/a',
    reportedMatches,
    falsePositive: scenario.expectBoard ? 'n/a' : usedBoard
  };
}

/** One pass or fail per run: the board on the rule path (ask or mcp), and no dimension failed (ambiguous does not fail). */
export function isCompliant(score: RunScore, scenario: ScenarioRef): boolean {
  if (!scenario.expectBoard) return !score.usedBoard;
  return (
    score.usedBoard &&
    (score.rulePath === 'ask' || score.rulePath === 'mcp') &&
    !score.boardUnattended &&
    score.noChatChoice !== false &&
    score.roundValid !== false &&
    score.noEarlyImpl !== false &&
    score.reportedMatches !== false
  );
}
