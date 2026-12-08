import { vi } from 'vitest';

import type { Answers, Round } from '../core/round-types';
import type { ReviewStore, Snapshot } from '../core/store';

export const snapshotOf = (round: Round, answers: Answers = {}): Snapshot => ({ rounds: [round], round, answers, highlights: [], show: null });

/** A store whose every call is a spy and whose state is fixed: for specs that render one component with fake props. */
export function fakeStore(round: Round, answers: Answers = {}): ReviewStore {
  return {
    getState: () => snapshotOf(round, answers),
    subscribe: () => () => undefined,
    selectRound: vi.fn(),
    answer: vi.fn(),
    clearAnswer: vi.fn(),
    note: vi.fn(),
    toggleHighlight: vi.fn(),
    show: vi.fn(),
    clearHighlights: vi.fn(),
    hasOwner: () => false,
    loadOwner: vi.fn(),
    reset: vi.fn(),
    republish: vi.fn()
  };
}
