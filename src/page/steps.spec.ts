// living-docs-exempt — spec only; docs/item-steps.md describes the steps. plan-exempt — a small part of issue 15
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type PageToPanel, type PanelToPage, toPage, toPanel } from '../core/messages';

import { clearAllOps } from './ops';
import { startPage } from './page-runtime';
import { runSteps } from './steps';

const none = () => false;

beforeEach(() => {
  document.body.innerHTML = '<input id="q" type="text"><input id="pw" type="password"><textarea id="note"></textarea><button id="go">Go</button><ul id="list"></ul>';
});

describe('runSteps', () => {
  it('T1: types as a person does (input then change, through the native setter) and clicks the first match', async () => {
    const seen: string[] = [];
    const q = document.querySelector<HTMLInputElement>('#q')!;
    q.addEventListener('input', () => seen.push(`input:${q.value}`));
    q.addEventListener('change', () => seen.push(`change:${q.value}`));
    document.querySelector('#go')!.addEventListener('click', () => seen.push('click'));
    await runSteps(document, [{ type: '#q', text: 'giao hang' }, { click: 'button' }], none, 0);
    expect(seen).toEqual(['input:giao hang', 'change:giao hang', 'click']);
  });

  it('T2: a selector that finds nothing, or that the browser rejects, does nothing and stops nothing', async () => {
    const clicked = vi.fn();
    document.querySelector('#go')!.addEventListener('click', clicked);
    await runSteps(document, [{ click: '.missing' }, { click: '!!bad' }, { type: '.missing', text: 'x' }, { click: '#go' }], none, 0);
    expect(clicked).toHaveBeenCalledOnce();
  });

  it('T3: a password field is not typed into, a textarea is, and an element of the board\'s own layer is skipped', async () => {
    await runSteps(document, [{ type: '#pw', text: 'secret' }, { type: '#note', text: 'a note' }], none, 0);
    expect(document.querySelector<HTMLInputElement>('#pw')!.value).toBe('');
    expect(document.querySelector<HTMLTextAreaElement>('#note')!.value).toBe('a note');
    const clicked = vi.fn();
    document.querySelector('#go')!.addEventListener('click', clicked);
    await runSteps(document, [{ click: '#go' }], (node) => node.id === 'go', 0);
    expect(clicked).not.toHaveBeenCalled();
  });
});

describe('the page waits for the steps before it applies operations', () => {
  let replies: PageToPanel[];
  let stop: (() => void) | undefined;
  const fromPanel = (message: PanelToPage) => window.dispatchEvent(new MessageEvent('message', { data: toPage(message), source: window }));

  beforeEach(() => {
    replies = [];
    vi.spyOn(window, 'postMessage').mockImplementation(((data: unknown) => {
      const envelope = data as { source?: string; message?: PageToPanel };
      if (envelope?.source === toPanel({ type: 'ready' }).source && envelope.message) replies.push(envelope.message);
    }) as typeof window.postMessage);
  });
  afterEach(() => {
    stop?.();
    clearAllOps(document);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('T4: runSteps then applyOps: the operation lands on what the click drew, not before; messages after it are in order', async () => {
    vi.useFakeTimers();
    stop = startPage({ show: () => 1, clear: () => undefined, destroy: () => undefined }).destroy;
    document.querySelector('#go')!.addEventListener('click', () => {
      document.querySelector('#list')!.innerHTML = '<li class="row">drawn by the click</li>';
    });
    fromPanel({ type: 'runSteps', itemId: 'UI-1', steps: [{ click: '#go' }] });
    fromPanel({ type: 'applyOps', itemId: 'UI-1', ops: [{ op: 'setText', selector: '.row', text: 'changed' }] });
    fromPanel({ type: 'probe', selectors: ['.row'] });
    await vi.advanceTimersByTimeAsync(0); // the click ran; the pause after it has not passed
    expect(document.querySelector('.row')?.textContent).toBe('drawn by the click'); // plan-exempt — a small part of issue 15. living-docs-exempt — spec
    expect(replies.some((reply) => reply.type === 'opsApplied')).toBe(false);
    await vi.advanceTimersByTimeAsync(500);
    expect(document.querySelector('.row')?.textContent).toBe('changed');
    expect(replies.filter((reply) => reply.type === 'opsApplied')).toEqual([{ type: 'opsApplied', itemId: 'UI-1', matched: 1, missed: [] }]);
    expect(replies.find((reply) => reply.type === 'probed')).toEqual({ type: 'probed', found: [{ selector: '.row', count: 1 }] });
  });

  it('T5: with no steps pending a message acts at once', () => {
    stop = startPage({ show: () => 1, clear: () => undefined, destroy: () => undefined }).destroy;
    document.querySelector('#list')!.innerHTML = '<li class="row">x</li>';
    fromPanel({ type: 'applyOps', itemId: 'UI-1', ops: [{ op: 'setText', selector: '.row', text: 'now' }] });
    expect(document.querySelector('.row')?.textContent).toBe('now');
  });
});
