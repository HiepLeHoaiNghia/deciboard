import { answerItem, clearItem, noteItem } from './answers';
import { effectsOf, marksOf } from './effects';
import { accentOf } from './highlight-color';
import type { PreviewState } from './protocol';
import { type Answers, type Round } from './round-types';
import { hashOf, loadAnswers, ownerAnswersOf, type OwnerFile, saveAnswers } from './storage';

type Deps = {
  rounds: Round[];
  /** `null` when the browser blocks storage: the answers then live in memory and in the URL hash. */
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  readHash: () => string;
  writeHash: (hash: string) => void;
  /** Sends the state to the preview. */
  publish: (state: PreviewState) => void;
  now: () => string;
  /** The owner's answers by round id (`r3`): the panel offers to load them. */
  owner: Record<string, OwnerFile>;
};

export type Snapshot = {
  rounds: Round[];
  round: Round;
  answers: Answers;
  highlights: string[];
  show: { id: string; nonce: number } | null;
};

/** What the panel and the manager entry call on the store. */
export type ReviewStore = {
  getState: () => Snapshot;
  subscribe: (listener: () => void) => () => void;
  selectRound: (id: string) => void;
  answer: (id: string, value: string) => void;
  /** Takes the answer of the item back, as if it was never chosen. */
  clearAnswer: (id: string) => void;
  note: (id: string, text: string) => void;
  toggleHighlight: (id: string) => void;
  /** Marks the item as the one Show me points at and returns the story to open (undefined for an unknown item). */
  show: (id: string) => string | undefined;
  clearHighlights: () => void;
  hasOwner: () => boolean;
  loadOwner: () => void;
  reset: () => void;
  /** The preview has just loaded and asks for the state. */
  republish: () => void;
};

/** The state of the Review panel. It lives outside React, so the preview gets the answers even while the panel tab is closed. */
export function createReviewStore(deps: Deps): ReviewStore {
  const listeners = new Set<() => void>();
  let nonce = 0;
  let current: Snapshot = {
    rounds: deps.rounds,
    round: deps.rounds[deps.rounds.length - 1],
    answers: {},
    highlights: [],
    show: null
  };
  current = { ...current, answers: loadAnswers(current.round, deps.storage, deps.readHash(), deps.now) };

  const state = (): PreviewState => {
    const { round, answers, highlights, show } = current;
    const marks = marksOf(round, answers, highlights, show?.id ?? null);
    return {
      round: round.id,
      effects: effectsOf(round, answers),
      show: marks.show && show ? { ...marks.show, nonce: show.nonce } : null,
      marks: marks.marks,
      accent: accentOf(round)
    };
  };

  const change = (next: Partial<Snapshot>, persist = false) => {
    current = { ...current, ...next };
    if (persist) {
      saveAnswers(current.round, deps.storage, current.answers);
      deps.writeHash(hashOf(current.round, current.answers));
    }
    deps.publish(state());
    listeners.forEach((listener) => listener());
  };

  const ownerFile = () => deps.owner[current.round.id];

  const store: ReviewStore = {
    getState: () => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    selectRound: (id: string) => {
      const round = deps.rounds.find((entry) => entry.id === id);
      if (round) {
        change({
          round,
          answers: loadAnswers(round, deps.storage, deps.readHash(), deps.now),
          highlights: [],
          show: null
        });
        deps.writeHash(hashOf(round, current.answers));
      }
    },
    answer: (id: string, value: string) =>
      change({ answers: answerItem(current.answers, id, value, deps.now()) }, true),
    clearAnswer: (id: string) => change({ answers: clearItem(current.answers, id) }, true),
    note: (id: string, text: string) => change({ answers: noteItem(current.answers, id, text, deps.now()) }, true),
    toggleHighlight: (id: string) =>
      change({
        highlights: current.highlights.includes(id)
          ? current.highlights.filter((item) => item !== id)
          : [...current.highlights, id]
      }),
    /** Marks the item as the one Show me points at, and returns the story to open. Show me on a component also turns its highlight on. */
    show: (id: string) => {
      const item = current.round.items.find((entry) => entry.id === id);
      if (!item) {
        return undefined;
      }
      const lit = item.highlight && !current.highlights.includes(id) ? [...current.highlights, id] : current.highlights;
      nonce += 1;
      change({ show: { id, nonce }, highlights: lit });
      return item.story;
    },
    clearHighlights: () => change({ highlights: [], show: null }),
    hasOwner: () => Object.keys(ownerAnswersOf(current.round, ownerFile())).length > 0,
    loadOwner: () => {
      const loaded = ownerAnswersOf(current.round, ownerFile());
      if (Object.keys(loaded).length > 0) {
        change({ answers: loaded }, true);
      }
    },
    reset: () => change({ answers: {}, highlights: [], show: null }, true),
    /** The preview has just loaded and asks for the state. */
    republish: () => deps.publish(state())
  };

  deps.publish(state());
  if (Object.keys(current.answers).length > 0) {
    deps.writeHash(hashOf(current.round, current.answers));
  }
  return store;
}
