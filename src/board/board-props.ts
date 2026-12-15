// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import type { ReactNode } from 'react';

import type { ProbeReport } from '../core/probe';
import type { Feedback } from '../core/feedback';
import type { Answers, Round } from '../core/round-types';
import type { Changed, TrailEntry } from '../core/trail';

import type { Changes } from './frame-reload';
import type { Language } from './i18n'; // living-docs-exempt — import
import type { SaveStatus } from './sidebar';

export type ReviewBoardProps = {
  round: Round;
  /** The address of the page under review: the frame shows it. Omit or empty for standalone full-width mode. */
  target?: string | null;
  /** Answers to start from (a file the host read). A new round has none: nothing is preselected. */
  initialAnswers?: Answers;
  /** Called with every answer set that changes (the host saves it). */
  onAnswers?: (answers: Answers) => void;
  /** Requests to revise an item that the answers file already holds. */
  initialFeedback?: Feedback[];
  /** Items the agent presented again, changed, since the person asked. */
  initialRevised?: string[];
  /** Called with the requests and the revised marks whenever either changes (the host saves them). */
  onFeedback?: (feedback: Feedback[], revised: string[]) => void;
  /** Where the round file and its answers file are, for the text copied for an agent. */
  paths?: { round: string; answers: string };
  /** How the host's save is going, shown in the sidebar. */
  saveStatus?: SaveStatus;
  /** `light` or `dark` forces a theme; left out, the system's preference decides. */
  theme?: 'light' | 'dark';
  /** The language of the words of the board; left out, it is `round.language` (a project that embeds the board decides for itself). The standalone board gives the one the person chose. living-docs-exempt — docs/responsive-language.md */
  language?: Language;
  /** The person chose another language in the menu. Without it the menu has no Language entry. */
  onLanguage?: (language: Language) => void;
  /** Where the width, collapsed state and open sections are remembered; `null` remembers nothing. Default: `localStorage`. */
  layoutStorage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** `--watch`: the host's revisions of the page. A new revision reloads only the frame (never while a note is being typed). Keep the same function between renders. */
  changes?: Changes;
  /** Every change of an answer, from the answers file; shown on the cards. */
  history?: TrailEntry[];
  /** The items that changed since they were answered (the round was presented again). */
  changed?: Changed[];
  /** The person keeps the answer of an item that changed. */
  onKeep?: (item: string) => void;
  /** The host kept the person's Submit and no answer changed since. Needs `onSubmit`. */
  submitted?: boolean;
  /** The change requests went to the agent and it has not presented the round again: the board is locked (no choice, no Confirm all) until it does. */
  revisionSent?: boolean;
  /** The person pressed "Undo send" on a board locked after sending its change requests: the round opens again, the requests kept as drafts. */
  onUnsend?: () => void;
  /** The person pressed Submit. Without it the board has no Submit button (an embedding project decides for itself when a round is done). */
  onSubmit?: () => void;
  /** Called each time the page under review says how many elements each selector of the round finds: the selectors that found none (the host tells the agent). Needs a `target`. */
  onProbe?: (report: ProbeReport) => void;
  /** Controls drawn beside the Submit button (the Share control of the host). Without it there are none. */
  share?: ReactNode;
};
