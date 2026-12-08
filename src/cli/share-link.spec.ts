// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fixtureRound } from '../export/fixtures';
import { createShareStore, type ShareStore } from '../share/share-store';

import { parseArgs } from './args';
import type { Io } from './io';
import { run } from './run';

describe('deciboard share link | list | revoke: the command line', () => {
  it('A1: link needs the round and the public address; access and expiry default to the safe ones', () => {
    expect(parseArgs(['share', 'link', 'r.json', '--public-url', 'https://decide.example.com/'])).toEqual({
      kind: 'share-link',
      round: 'r.json',
      origin: 'https://decide.example.com',
      access: 'view',
      expiry: { kind: 'days', days: 7 }
    });
    expect(parseArgs(['share', 'link', 'r.json', '--public-url=https://a.example.com', '--access', 'answer', '--expires', '30d'])).toMatchObject({ access: 'answer', expiry: { kind: 'days', days: 30 } });
    expect(parseArgs(['share', 'link', 'r.json', '--public-url', 'https://a.example.com', '--expires', 'never'])).toMatchObject({ expiry: { kind: 'never' } });
    expect(parseArgs(['share', 'link', 'r.json', '--public-url', 'https://a.example.com', '--expires', 'submit'])).toMatchObject({ expiry: { kind: 'submit' } });
  });

  it('A2: a missing round, address, a bad address, access or expiry, and a stray option are refused with the usage', () => {
    const url = ['--public-url', 'https://a.example.com'];
    for (const args of [['link'], ['link', 'r.json'], ['link', 'r.json', '--public-url', 'ftp://x'], ['link', 'r.json', '--public-url', 'https://a.example.com/path'], ['link', 'r.json', ...url, '--access', 'edit'], ['link', 'r.json', ...url, '--expires', '400d'], ['link', 'r.json', ...url, '--expires', '0d'], ['link', 'r.json', ...url, '--expires', 'soon'], ['link', 'r.json', ...url, '--nope'], ['link', 'a.json', 'b.json', ...url], ['revoke'], ['list', '--access', 'view']]) {
      const parsed = parseArgs(['share', ...args]);
      expect(parsed.kind, args.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message, args.join(' ')).toContain('deciboard share');
    }
  });

  it('A3: list and revoke parse; a round file is still a snapshot, as before', () => {
    expect(parseArgs(['share', 'list'])).toEqual({ kind: 'share-list', round: undefined });
    expect(parseArgs(['share', 'list', 'r.json'])).toEqual({ kind: 'share-list', round: 'r.json' });
    expect(parseArgs(['share', 'revoke', 'ab12cd'])).toEqual({ kind: 'share-revoke', id: 'ab12cd' });
    expect(parseArgs(['share', 'r.json'])).toMatchObject({ kind: 'share', source: 'r.json' });
  });
});

describe('deciboard share link | list | revoke through run()', () => {
  let dir: string;
  let roundPath: string;
  let store: ShareStore;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-share-link-'));
    roundPath = join(dir, 'pick.round.json');
    writeFileSync(roundPath, JSON.stringify(fixtureRound));
    store = createShareStore(join(dir, 'home'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const env = (extra: Partial<Io> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (text) => void out.push(text), err: (text) => void err.push(text), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, shares: store, ...extra };
    return { io, out: () => out.join(''), err: () => err.join('') };
  };

  it('R1: link prints only the address on stdout, keeps the token as a hash, and says on stderr what it opens and how to stop it', async () => {
    const o = env();
    const result = await run(['share', 'link', roundPath, '--public-url', 'https://decide.example.com', '--access', 'answer', '--expires', 'submit'], o.io);
    expect(result.code).toBe(0);
    const address = o.out().trim();
    expect(address).toMatch(/^https:\/\/decide\.example\.com\/s\/[\w-]{20,}$/);
    const token = address.split('/s/')[1];
    expect(store.check(token, fixtureRound.id)).toMatchObject({ ok: true, record: { access: 'answer', expiry: { kind: 'submit' } } });
    expect(store.check(token, 'another-round')).toEqual({ ok: false, reason: 'other-round' });
    expect(o.err()).toContain('deciboard share revoke');
    expect(o.err()).toContain('--port 4747');
    expect(o.out()).not.toContain('deciboard share revoke');
  });

  it('R2: list shows the open links of one round or all, no token; revoke stops one and says when there is none', async () => {
    const made = store.create({ roundId: fixtureRound.id, access: 'view', expiry: { kind: 'days', days: 7 } });
    store.create({ roundId: 'other-round' });
    const some = env();
    await run(['share', 'list', roundPath], some.io);
    expect(some.out()).toContain(made.record.id);
    expect(some.out()).toContain('view');
    expect(some.out()).toContain('7d');
    expect(some.out()).not.toContain('other-round');
    expect(some.out()).not.toContain(made.token);
    const every = env();
    await run(['share', 'list'], every.io);
    expect(every.out().trim().split('\n')).toHaveLength(2);

    const stop = env();
    expect((await run(['share', 'revoke', made.record.id], stop.io)).code).toBe(0);
    expect(store.check(made.token, fixtureRound.id)).toEqual({ ok: false, reason: 'revoked' });
    const again = env();
    expect((await run(['share', 'revoke', made.record.id], again.io)).code).toBe(1);
    expect(again.err()).toContain('No open link');
    const none = env();
    await run(['share', 'list', roundPath], none.io);
    expect(none.out()).toBe('No open links.\n');
  });

  it('R3: a round that does not exist or is refused makes no link; no store says so', async () => {
    const o = env();
    expect((await run(['share', 'link', join(dir, 'nope.json'), '--public-url', 'https://a.example.com'], o.io)).code).not.toBe(0);
    expect(store.list()).toEqual([]);
    const bare = env({ shares: undefined });
    expect((await run(['share', 'list'], bare.io)).code).toBe(1);
    expect(bare.err()).toContain('no link store');
  });
});
