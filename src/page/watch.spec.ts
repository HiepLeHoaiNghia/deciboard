import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchDom, type Watcher } from './watch';

/** A frame the test runs by hand, so every step is deterministic. */
const frames = () => {
  const queue: Array<() => void> = [];
  return {
    schedule: (run: () => void) => void queue.push(run),
    pending: () => queue.length,
    run: () => queue.splice(0).forEach((run) => run())
  };
};
/** MutationObserver callbacks are microtasks: wait for them. */
const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

let watcher: Watcher | undefined;
beforeEach(() => {
  document.body.innerHTML = '<main id="m"><p id="a">a</p></main><div id="layer" data-own></div>';
});
afterEach(() => {
  watcher?.stop();
  watcher = undefined;
});

const options = (over: Partial<Parameters<typeof watchDom>[1]> = {}) => {
  const clock = { at: 0 };
  const frame = frames();
  const reapply = vi.fn();
  const warn = vi.fn();
  watcher = watchDom(document, {
    reapply,
    ignore: (node) => node instanceof Element && node.closest('[data-own]') !== null,
    warn,
    now: () => clock.at,
    schedule: frame.schedule,
    ...over
  });
  return { clock, frame, reapply, warn };
};
const mutate = () => document.getElementById('m')?.append(document.createElement('i'));

describe('watchDom', () => {
  it('lays the operations on again once per frame, however many nodes the page changed', async () => {
    const { frame, reapply } = options();
    watcher?.start();
    mutate();
    mutate();
    document.getElementById('a')?.replaceWith(document.createElement('p'));
    await settle();
    expect(reapply).not.toHaveBeenCalled();
    expect(frame.pending()).toBe(1);
    frame.run();
    expect(reapply).toHaveBeenCalledTimes(1);
  });

  it('does nothing before start and after stop', async () => {
    const { frame, reapply } = options();
    mutate();
    await settle();
    expect(frame.pending()).toBe(0);
    watcher?.start();
    watcher?.stop();
    mutate();
    await settle();
    expect(frame.pending()).toBe(0);
    expect(reapply).not.toHaveBeenCalled();
  });

  it("ignores what happens inside the part that is the script's own (the outline layer)", async () => {
    const { frame } = options();
    watcher?.start();
    document.getElementById('layer')?.append(document.createElement('div'));
    await settle();
    expect(frame.pending()).toBe(0);
  });

  it('does not see its own writes: what reapply changes does not call reapply again', async () => {
    const write = vi.fn(() => void document.getElementById('a')?.append(document.createElement('b')));
    const { frame } = options({ reapply: write });
    watcher?.start();
    mutate();
    await settle();
    frame.run();
    await settle();
    expect(write).toHaveBeenCalledTimes(1);
    expect(frame.pending()).toBe(0);
  });

  it('stops with a warning when a page keeps changing in a loop: at most N times in one second', async () => {
    const { frame, reapply, warn, clock } = options({ perSecond: 4 });
    watcher?.start();
    for (let turn = 0; turn < 12; turn += 1) {
      clock.at = turn * 16;
      mutate();
      await settle();
      frame.run();
    }
    expect(reapply).toHaveBeenCalledTimes(4);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/keeps changing/);
    expect(watcher?.tripped).toBe(true);
    mutate();
    await settle();
    expect(frame.pending()).toBe(0);
  });

  it('a page that changes now and then (less than N a second) is never stopped', async () => {
    const { frame, reapply, warn, clock } = options({ perSecond: 4 });
    watcher?.start();
    for (let turn = 0; turn < 30; turn += 1) {
      clock.at = turn * 400;
      mutate();
      await settle();
      frame.run();
    }
    expect(reapply).toHaveBeenCalledTimes(30);
    expect(warn).not.toHaveBeenCalled();
    expect(watcher?.tripped).toBe(false);
  });

  it('start again arms it after a stop caused by a loop', async () => {
    const { frame, reapply, clock } = options({ perSecond: 2 });
    watcher?.start();
    for (let turn = 0; turn < 4; turn += 1) {
      clock.at = turn * 10;
      mutate();
      await settle();
      frame.run();
    }
    expect(watcher?.tripped).toBe(true);
    clock.at = 5000;
    watcher?.start();
    expect(watcher?.tripped).toBe(false);
    reapply.mockClear();
    mutate();
    await settle();
    frame.run();
    expect(reapply).toHaveBeenCalledTimes(1);
  });
});
