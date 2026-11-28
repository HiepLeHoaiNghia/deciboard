import { describe, expect, it } from 'vitest';

import {
  BOARD_SOURCE,
  fromBoard,
  fromPage,
  messagesOf,
  opsOf,
  PAGE_SOURCE,
  type PageToPanel,
  type PanelToPage,
  toPage,
  toPanel
} from './messages';
import type { PreviewState } from './protocol';
import { NONE, type Op, type Round } from './round-types';

const empty: PreviewState = { round: 'r3', effects: { fx: {}, notes: {} }, show: null, marks: [] };

describe('messagesOf', () => {
  it('says clear when there is nothing to show and no effect', () => {
    expect(messagesOf(empty)).toEqual([{ type: 'clear' }]);
  });

  it('sets every effect, by key', () => {
    const state = { ...empty, effects: { fx: { O5: 'longest', C1: 'reject' }, notes: {} } };
    expect(messagesOf(state)).toEqual([
      { type: 'clear' },
      { type: 'setEffect', key: 'O5', value: 'longest' },
      { type: 'setEffect', key: 'C1', value: 'reject' }
    ]);
  });

  it('shows the Show me target first, then each mark, with the label', () => {
    const state: PreviewState = {
      ...empty,
      show: { id: 'O-5', selector: '[data-x]', text: 'Decision O-5 is about this', short: 'Decision O-5', nonce: 2 },
      marks: [{ id: 'C-1', selector: '[role=tablist]', text: 'Tabs: proposed', short: 'Tabs', kind: 'approve' }]
    };
    expect(messagesOf(state)).toEqual([
      { type: 'clear' },
      { type: 'show', target: '[data-x]', label: 'Decision O-5 is about this', pulse: true },
      { type: 'show', target: '[role=tablist]', label: 'Tabs: proposed', pulse: false }
    ]);
  });
});

describe('the accent of the outline (Phase 4c)', () => {
  const state: PreviewState = {
    ...empty,
    accent: '#1d6f42',
    show: { id: 'O-5', selector: '[data-x]', text: 'Decision O-5 is about this', short: 'Decision O-5', nonce: 2 },
    marks: [{ id: 'C-1', selector: '[role=tablist]', text: 'Tabs: proposed', short: 'Tabs', kind: 'approve' }]
  };

  it('sends the accent of the round with Show me and with every mark', () => {
    expect(messagesOf(state)).toEqual([
      { type: 'clear' },
      { type: 'show', target: '[data-x]', label: 'Decision O-5 is about this', pulse: true, accent: '#1d6f42' },
      { type: 'show', target: '[role=tablist]', label: 'Tabs: proposed', pulse: false, accent: '#1d6f42' }
    ]);
  });

  it('sends no accent when the state has none: the page then draws the default one', () => {
    const plain = messagesOf({ ...state, accent: undefined });
    expect(plain.every((message) => !('accent' in message))).toBe(true);
  });

  it('a page reads a show message with an accent as text, and refuses one whose accent is not text', () => {
    const show = { type: 'show', target: '#a', label: 'A', pulse: true };
    expect(fromBoard(toPage({ ...show, accent: '#1d6f42' } as PanelToPage))).toEqual({ ...show, accent: '#1d6f42' });
    expect(fromBoard(toPage(show as PanelToPage))).toEqual(show);
    expect(fromBoard(toPage({ ...show, accent: 12 } as unknown as PanelToPage))).toBeNull();
  });
});

describe('the ops messages (tier 1)', () => {
  const hide: Op = { op: 'hide', selector: '.a' };
  const label: Op = { op: 'setText', selector: '.b', text: 'Hi' };
  const round = (): Round =>
    ({
      id: 'r',
      items: [
        { id: 'O-1', options: [{ value: 'yes', ops: [hide, label] }, { value: 'no' }] },
        {
          id: 'O-2',
          options: [
            { value: 'a', ops: [hide] },
            { value: 'b', ops: [label] }
          ]
        },
        { id: 'O-3', options: [{ value: 'x' }] }
      ]
    }) as unknown as Round;
  const answer = (value: string) => ({ answer: value, note: '', timestamp: 't' });

  it('opsOf lists the ops of the chosen option; an item with ops on some option but none chosen maps to []', () => {
    expect(opsOf(round(), { 'O-1': answer('yes'), 'O-2': answer('b') })).toEqual({
      'O-1': [hide, label],
      'O-2': [label]
    });
    expect(opsOf(round(), { 'O-1': answer('no') })).toEqual({ 'O-1': [], 'O-2': [] });
    expect(opsOf(round(), { 'O-1': answer(NONE) })).toEqual({ 'O-1': [], 'O-2': [] });
  });

  it('messagesOf applies the ops of an item that has them and clears those of an item that has none, before Show me', () => {
    const state: PreviewState = {
      ...empty,
      ops: { 'O-1': [hide], 'O-2': [] },
      show: { id: 'O-1', selector: '.a', text: 'T', short: 'S', nonce: 1 }
    };
    expect(messagesOf(state)).toEqual([
      { type: 'clear' },
      { type: 'applyOps', itemId: 'O-1', ops: [hide] },
      { type: 'clearOps', itemId: 'O-2' },
      { type: 'show', target: '.a', label: 'T', pulse: true }
    ]);
  });

  it('a state without ops sends no ops message at all', () => {
    expect(messagesOf(empty).some((message) => message.type === 'applyOps' || message.type === 'clearOps')).toBe(false);
  });
});

describe('the envelopes on the wire', () => {
  it('wrap a message for the page and for the panel, and unwrap only what is addressed to that side', () => {
    const toPageMessage: PanelToPage = { type: 'clear' };
    const toPanelMessage: PageToPanel = { type: 'opsApplied', itemId: 'O-1', matched: 2, missed: ['.x'] };
    expect(toPage(toPageMessage)).toEqual({ source: BOARD_SOURCE, message: toPageMessage });
    expect(toPanel(toPanelMessage)).toEqual({ source: PAGE_SOURCE, message: toPanelMessage });
    expect(fromBoard(toPage(toPageMessage))).toEqual(toPageMessage);
    expect(fromPage(toPanel(toPanelMessage))).toEqual(toPanelMessage);
  });

  it('ignore a foreign payload, the other side, and a message of an unknown type', () => {
    for (const data of [null, 'x', 42, {}, { source: 'other', message: { type: 'clear' } }, { source: BOARD_SOURCE }]) {
      expect(fromBoard(data)).toBeNull();
      expect(fromPage(data)).toBeNull();
    }
    expect(fromPage(toPage({ type: 'clear' }))).toBeNull();
    expect(fromBoard(toPanel({ type: 'ready' }))).toBeNull();
    expect(fromBoard({ source: BOARD_SOURCE, message: { type: 'format-disk' } })).toBeNull();
    expect(fromBoard({ source: BOARD_SOURCE, message: { type: 'applyOps', itemId: 'O-1', ops: 'no' } })).toBeNull();
    expect(fromPage({ source: PAGE_SOURCE, message: { type: 'opsApplied', itemId: 'O-1' } })).toBeNull();
  });
});

describe('the state the page reports', () => {
  it('ready names the address the page shows (path and search); an older script that names none is still read', () => {
    const ready: PageToPanel = { type: 'ready', state: '/ui/work/index.html?state=thread' };
    expect(fromPage(toPanel(ready))).toEqual(ready);
    expect(fromPage(toPanel({ type: 'ready' }))).toEqual({ type: 'ready' });
    expect(fromPage({ source: PAGE_SOURCE, message: { type: 'ready', state: 7 } })).toBeNull();
  });

  it('stateChanged and navigated carry the state as text, and are refused without one', () => {
    for (const type of ['stateChanged', 'navigated'] as const) {
      const message: PageToPanel = { type, state: '/x?state=vacant' };
      expect(fromPage(toPanel(message))).toEqual(message);
      expect(fromPage({ source: PAGE_SOURCE, message: { type } })).toBeNull();
      expect(fromPage({ source: PAGE_SOURCE, message: { type, state: null } })).toBeNull();
      expect(fromBoard(toPanel(message))).toBeNull();
    }
  });
});

describe('probe and probed', () => {
  it('probe carries a list of selectors from the board; probed carries counts from the page; each is refused when it is malformed or from the other side', () => {
    const probe: PanelToPage = { type: 'probe', selectors: ['.a', '#b'] };
    const probed: PageToPanel = { type: 'probed', found: [{ selector: '.a', count: 0 }] };
    expect(fromBoard(toPage(probe))).toEqual(probe);
    expect(fromPage(toPanel(probed))).toEqual(probed);
    expect(fromBoard({ source: BOARD_SOURCE, message: { type: 'probe', selectors: [1] } })).toBeNull();
    expect(fromPage({ source: PAGE_SOURCE, message: { type: 'probed', found: [{ selector: '.a' }] } })).toBeNull();
    expect(fromPage(toPage(probe as unknown as PanelToPage) as never)).toBeNull();
  });
});
