import { beforeEach, describe, expect, it, vi } from 'vitest';

import ownerR3 from './fixtures/owner-r3.json';
import { rounds as realRounds } from './fixtures/rounds';
import type { PreviewState } from './protocol';
import type { Round } from './round-types';
import { storageKey } from './storage';
import { createReviewStore } from './store';

const r3 = realRounds.find((entry) => entry.id === 'r3') as Round;
const r4: Round = {
  id: 'r4',
  title: 'Round 4',
  how: 'how',
  noPreference: 'No preference',
  groups: [{ id: 'g', label: 'G', how: 'h' }],
  conflicts: [],
  items: [
    {
      id: 'X-1',
      group: 'g',
      question: 'q',
      story: 'pages-work--running',
      where: 'w',
      target: '[data-testid=x]',
      options: [{ value: 'a', label: 'A' }],
      example: 'e',
      onScreen: 'o',
      effect: 'X1'
    }
  ]
};

let data: Map<string, string>;
let hash: string;
let published: PreviewState[];
let clock: number;

const make = (rounds: Round[] = [r3, r4], start?: string) => {
  hash = start ?? '';
  return createReviewStore({
    rounds,
    storage: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) },
    readHash: () => hash,
    writeHash: (next) => {
      hash = next;
    },
    publish: (state) => published.push(state),
    now: () => new Date(Date.UTC(2026, 9, 18, 10, 0, clock++)).toISOString(),
    owner: { r3: ownerR3 }
  });
};

beforeEach(() => {
  data = new Map();
  published = [];
  clock = 0;
});

describe('createReviewStore', () => {
  it('opens on the newest round with nothing answered and nothing preselected, and publishes that state', () => {
    const store = make();
    const state = store.getState();
    expect(state.round.id).toBe('r4');
    expect(state.answers).toEqual({});
    expect(published.at(-1)).toMatchObject({ round: 'r4', effects: { fx: {}, notes: {} }, show: null, marks: [] });
  });

  it('publishes the accent of the outline: the default one, or the colour the round names (Phase 4c)', () => {
    make();
    expect(published.at(-1)?.accent).toBe('#0b57d0');
    published = [];
    make([{ ...r4, highlight: { color: '#1d6f42' } }]);
    expect(published.at(-1)?.accent).toBe('#1d6f42');
  });

  it('records an answer, saves it under its round, mirrors it in the URL hash and publishes the effect', () => {
    const store = make();
    store.selectRound('r3');
    store.answer('O-5', 'longest');
    expect(store.getState().answers['O-5']).toMatchObject({ answer: 'longest' });
    expect(JSON.parse(data.get(storageKey(r3)) ?? '{}')['O-5']).toMatchObject({ answer: 'longest' });
    expect(hash).toBe('#round=r3&O-5=longest');
    expect(published.at(-1)?.effects.fx).toEqual({ O5: 'longest' });
  });

  it('restores the answers of the round from storage on a new session', () => {
    const first = make();
    first.selectRound('r3');
    first.answer('O-2', 'yes');
    first.note('O-2', 'dialog please');
    const second = make([r3], '');
    expect(second.getState().answers['O-2']).toMatchObject({ answer: 'yes', note: 'dialog please' });
  });

  it('restores the answers from the URL hash (a link carries them)', () => {
    const store = make([r3], '#round=r3&O-8=retire');
    expect(store.getState().answers['O-8']).toMatchObject({ answer: 'retire' });
    expect(published.at(-1)?.effects.fx).toEqual({ O8: 'retire' });
  });

  it('switching rounds shows the answers of that round only', () => {
    const store = make();
    store.selectRound('r3');
    store.answer('O-1', 'failed');
    store.selectRound('r4');
    expect(store.getState().answers).toEqual({});
    store.answer('X-1', 'a');
    store.selectRound('r3');
    expect(Object.keys(store.getState().answers)).toEqual(['O-1']);
  });

  it('keeps a note with the answer, and a change answer publishes its note', () => {
    const store = make([r3]);
    store.answer('C-6', 'change');
    store.note('C-6', 'two columns');
    expect(published.at(-1)?.effects.notes).toEqual({ C6: 'two columns' });
    expect(published.at(-1)?.marks[0]).toMatchObject({ id: 'C-6', kind: 'change' });
  });

  it('Show me returns the story to open, bumps a counter so the same item can be shown again, and publishes the target', () => {
    const store = make([r3]);
    expect(store.show('O-5')).toBe('pages-work--needs-me-screen');
    const first = published.at(-1)?.show;
    expect(first).toMatchObject({ id: 'O-5', text: 'Decision O-5 is about this' });
    store.show('O-5');
    expect(published.at(-1)?.show?.nonce).toBeGreaterThan(first?.nonce ?? 0);
  });

  it('Show me on a component also turns its highlight on', () => {
    const store = make([r3]);
    store.show('C-1');
    expect(store.getState().highlights).toEqual(['C-1']);
    expect(published.at(-1)?.marks.map((mark) => mark.id)).toEqual(['C-1']);
  });

  it('toggles a highlight, and Clear highlights removes the highlights and the Show me', () => {
    const store = make([r3]);
    store.toggleHighlight('C-2');
    expect(store.getState().highlights).toEqual(['C-2']);
    store.show('O-1');
    store.clearHighlights();
    expect(store.getState().highlights).toEqual([]);
    expect(published.at(-1)).toMatchObject({ show: null, marks: [] });
  });

  it('loads the owner’s answers of r3 in one step, and does nothing for a round without a file', () => {
    const store = make();
    store.selectRound('r3');
    expect(store.hasOwner()).toBe(true);
    store.loadOwner();
    expect(Object.keys(store.getState().answers)).toHaveLength(17);
    expect(published.at(-1)?.effects.fx).toMatchObject({
      O1: 'wait',
      O3: 'yes',
      O5: 'newest',
      O8: 'keep',
      C1: 'approve'
    });
    store.selectRound('r4');
    expect(store.hasOwner()).toBe(false);
    store.loadOwner();
    expect(store.getState().answers).toEqual({});
  });

  it('resets the answers of the round, in storage and in the hash too', () => {
    const store = make([r3]);
    store.answer('O-1', 'wait');
    store.reset();
    expect(store.getState().answers).toEqual({});
    expect(hash).toBe('');
    expect(published.at(-1)?.effects.fx).toEqual({});
  });

  it('tells its listeners about every change, and stops when they unsubscribe', () => {
    const store = make([r3]);
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.answer('O-1', 'wait');
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    store.answer('O-2', 'yes');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('publishes again on request (a preview that has just loaded asks for the state)', () => {
    const store = make([r3]);
    store.answer('O-1', 'wait');
    const before = published.length;
    store.republish();
    expect(published).toHaveLength(before + 1);
    expect(published.at(-1)?.effects.fx).toEqual({ O1: 'wait' });
  });

  it('survives a blocked storage: the answers stay in memory and in the hash', () => {
    const blocked = createReviewStore({
      rounds: [r3],
      storage: null,
      readHash: () => '',
      writeHash: (next) => {
        hash = next;
      },
      publish: () => undefined,
      now: () => '2026-10-18T10:00:00.000Z',
      owner: {}
    });
    blocked.answer('O-1', 'wait');
    expect(blocked.getState().answers['O-1']).toMatchObject({ answer: 'wait' });
    expect(hash).toBe('#round=r3&O-1=wait');
  });
});
