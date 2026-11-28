import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { wishOf } from '../core/scope';

import { createOpener, WAIT_MS } from './frame-open';

const TARGET = '/ui/work/index.html?review=off&state=default';
const THREAD = wishOf(TARGET, '?state=thread');
const VACANT = wishOf(TARGET, '?state=vacant');
const AT_DEFAULT = TARGET;
const AT_THREAD = '/ui/work/index.html?state=thread&density=compact&review=off';

/** A frame that can be told things and shown what it was told. */
const fakeFrame = () => {
  const told = { sent: [] as string[], loaded: [] as string[], said: [] as string[] };
  const opener = createOpener({
    navigate: (address) => told.sent.push(address),
    load: (address) => told.loaded.push(address),
    say: (text) => told.said.push(text)
  });
  return { told, opener };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createOpener', () => {
  it('sends nothing when the page already shows the state, even when it has written its own address', () => {
    const { told, opener } = fakeFrame();
    expect(opener.open(THREAD, AT_THREAD)).toBe('shown');
    vi.advanceTimersByTime(WAIT_MS * 3);
    expect(told).toEqual({ sent: [], loaded: [], said: [] });
  });

  it('asks the page to navigate, and a page that says navigated in time is not reloaded and nothing is said', () => {
    const { told, opener } = fakeFrame();
    expect(opener.open(THREAD, AT_DEFAULT)).toBe('waiting');
    expect(told.sent).toEqual([THREAD.address]);
    vi.advanceTimersByTime(WAIT_MS - 1);
    opener.arrived(AT_THREAD);
    vi.advanceTimersByTime(WAIT_MS * 3);
    expect(told.loaded).toEqual([]);
    expect(told.said).toEqual([]);
  });

  it('falls back to loading the address after 400 ms with no reply, and says it reloaded', () => {
    const { told, opener } = fakeFrame();
    expect(WAIT_MS).toBe(400);
    opener.open(THREAD, AT_DEFAULT);
    vi.advanceTimersByTime(WAIT_MS - 1);
    expect(told.loaded).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(told.loaded).toEqual([THREAD.address]);
    expect(told.said).toEqual(['Opened ?state=thread (the page does not handle navigation, so it reloaded)']);
  });

  it('asks once while it waits for the same state, and a new document that says ready ends the wait', () => {
    const { told, opener } = fakeFrame();
    opener.open(THREAD, AT_DEFAULT);
    expect(opener.open(THREAD, AT_DEFAULT)).toBe('waiting');
    expect(told.sent).toEqual([THREAD.address]);
    vi.advanceTimersByTime(WAIT_MS);
    expect(opener.open(THREAD, AT_DEFAULT)).toBe('waiting');
    expect(told.loaded).toEqual([THREAD.address]);
    opener.loaded();
    expect(opener.open(wishOf(TARGET, '?state=default'), AT_THREAD)).toBe('waiting');
    expect(told.sent).toHaveLength(2);
  });

  it('a different state asked while it waits replaces the first: only the second can fall back', () => {
    const { told, opener } = fakeFrame();
    opener.open(THREAD, AT_DEFAULT);
    vi.advanceTimersByTime(200);
    opener.open(VACANT, AT_DEFAULT);
    vi.advanceTimersByTime(WAIT_MS - 1);
    expect(told.loaded).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(told.loaded).toEqual([VACANT.address]);
  });

  it('a page that arrives at another state than the one asked for does not end the wait', () => {
    const { told, opener } = fakeFrame();
    opener.open(THREAD, AT_DEFAULT);
    opener.arrived('/ui/work/index.html?review=off&state=running');
    vi.advanceTimersByTime(WAIT_MS);
    expect(told.loaded).toEqual([THREAD.address]);
  });

  it('stop cancels a wait that has not run out', () => {
    const { told, opener } = fakeFrame();
    opener.open(THREAD, AT_DEFAULT);
    opener.stop();
    vi.advanceTimersByTime(WAIT_MS * 2);
    expect(told.loaded).toEqual([]);
  });

  it('an address the page does not report yet (null) is not the state asked for', () => {
    const { told, opener } = fakeFrame();
    expect(opener.open(THREAD, null)).toBe('waiting');
    expect(told.sent).toEqual([THREAD.address]);
  });
});
