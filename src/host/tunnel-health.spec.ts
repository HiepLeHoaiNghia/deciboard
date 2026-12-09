// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { type Asker, createTunnelHealth } from './tunnel-health';

const GOOD = { ok: true } as const;
const bad = (reason: string) => ({ ok: false, reason }) as const;

/** A health check whose answers and clock are in the test's hands. */
const world = (answers: ('good' | string)[], graceMs = 180_000) => {
  let clock = 1_000;
  const queue = [...answers];
  const ask: Asker = async () => {
    const next = queue.shift() ?? 'good';
    return next === 'good' ? GOOD : bad(next);
  };
  const health = createTunnelHealth({ origin: 'https://x.example.net', ask, now: () => clock, graceMs });
  return { health, later: (ms: number) => void (clock += ms) };
};

describe('whether the public address opens from outside', () => {
  it('T1: it starts as checking, becomes ok after one good answer, and stays ok after a single bad one (a hiccup is not an outage)', async () => {
    const w = world(['good', 'the address answers HTTP 530, not this board', 'good']);
    expect(w.health.get()).toMatchObject({ state: 'checking', checkedAt: null, reason: null });
    await w.health.check();
    expect(w.health.get().state).toBe('ok');
    await w.health.check();
    expect(w.health.get()).toMatchObject({ state: 'ok', reason: 'the address answers HTTP 530, not this board' });
    await w.health.check();
    expect(w.health.get()).toMatchObject({ state: 'ok', reason: null });
  });

  it('T2: two bad answers in a row after it was ok make it down, with what was seen, from that moment; one good answer brings it back', async () => {
    const w = world(['good', 'no answer in 10 s', 'no answer in 10 s', 'good']);
    await w.health.check();
    w.later(15_000);
    await w.health.check();
    w.later(15_000);
    await w.health.check();
    expect(w.health.get()).toMatchObject({ state: 'down', reason: 'no answer in 10 s', since: 31_000 });
    w.later(15_000);
    await w.health.check();
    expect(w.health.get()).toMatchObject({ state: 'ok', reason: null, since: 46_000 });
  });

  it('T3: an address that never answered is only "checking" while a new tunnel may not resolve yet, and down once the grace is over', async () => {
    const w = world(['cannot reach it: ENOTFOUND', 'cannot reach it: ENOTFOUND', 'cannot reach it: ENOTFOUND']);
    await w.health.check();
    w.later(100_000);
    await w.health.check();
    expect(w.health.get().state).toBe('checking');
    w.later(100_000);
    await w.health.check();
    expect(w.health.get()).toMatchObject({ state: 'down', reason: 'cannot reach it: ENOTFOUND' });
  });

  it('T4: two checks never overlap: a slow answer is not asked again over its head', async () => {
    let asked = 0;
    let release: () => void = () => undefined;
    const ask: Asker = () => new Promise((resolve) => ((asked += 1), (release = () => resolve(GOOD))));
    const health = createTunnelHealth({ origin: 'https://x.example.net', ask });
    const first = health.check();
    await health.check();
    expect(asked).toBe(1);
    release();
    await first;
    expect(health.get().state).toBe('ok');
  });
});
