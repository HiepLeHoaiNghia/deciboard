// @vitest-environment node
// living-docs-exempt — spec only.
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { createShareStore, type ShareStore } from './share-store';

let clock = 1_000_000;
let dir: string;
let store: ShareStore;

beforeEach(() => {
  clock = 1_000_000;
  dir = mkdtempSync(join(tmpdir(), 'rb-share-'));
  store = createShareStore(dir, () => clock);
});

describe('share links', () => {
  it('S1: the token opens its round and is not written to disk, only its hash, in an owner-only file', () => {
    const { token, record } = store.create({ roundId: 'r1' });
    expect(token.length).toBeGreaterThanOrEqual(21);
    const text = readFileSync(join(dir, 'shares.json'), 'utf8');
    expect(text).not.toContain(token);
    expect(text).toContain(record.hash);
    // Windows has no owner-only mode bits: the check is for the systems that have them.
    if (process.platform !== 'win32') expect(statSync(join(dir, 'shares.json')).mode & 0o777).toBe(0o600);
    expect(store.check(token, 'r1').ok).toBe(true);
  });

  it('S2: a wrong token, and a token of another round, open nothing', () => {
    const { token } = store.create({ roundId: 'r1' });
    expect(store.check('nope', 'r1')).toEqual({ ok: false, reason: 'unknown' });
    expect(store.check(token, 'r2')).toEqual({ ok: false, reason: 'other-round' });
  });

  it('S3: Stop sharing closes the link at once, and only once', () => {
    const { token, record } = store.create({ roundId: 'r1' });
    expect(store.revoke(record.id)).toBe(true);
    expect(store.check(token, 'r1')).toEqual({ ok: false, reason: 'revoked' });
    expect(store.revoke(record.id)).toBe(false);
  });

  it('S4: a link of 7 days dies on day 8, and one "after Submit" dies when the round is submitted through it', () => {
    const week = store.create({ roundId: 'r1', expiry: { kind: 'days', days: 7 } });
    const once = store.create({ roundId: 'r1', expiry: { kind: 'submit' } });
    clock += 7 * 86_400_000;
    expect(store.check(week.token, 'r1').ok).toBe(true);
    clock += 1;
    expect(store.check(week.token, 'r1')).toEqual({ ok: false, reason: 'expired' });
    expect(store.check(once.token, 'r1').ok).toBe(true);
    store.markSubmitted(once.record.id);
    expect(store.check(once.token, 'r1')).toEqual({ ok: false, reason: 'expired' });
  });

  it('S5: Regenerate kills the old token and keeps the settings', () => {
    const first = store.create({ roundId: 'r1', access: 'view', expiry: { kind: 'days', days: 3 } });
    const next = store.regenerate(first.record.id);
    expect(next?.record).toMatchObject({ roundId: 'r1', access: 'view', expiry: { kind: 'days', days: 3 } });
    expect(store.check(first.token, 'r1')).toEqual({ ok: false, reason: 'revoked' });
    expect(store.check(next?.token ?? '', 'r1').ok).toBe(true);
  });

  it('S6: opening is counted only when asked, with the time of the last one', () => {
    const { token } = store.create({ roundId: 'r1' });
    store.check(token, 'r1');
    clock += 5;
    store.check(token, 'r1', { touch: true });
    expect(store.list('r1')[0]).toMatchObject({ opened: 1, lastOpenedAt: clock });
  });
});
