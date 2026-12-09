// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createShareStore, type ShareStore } from '../share/share-store';

import { parseArgs } from './args';
import type { Io } from './io';
import { run } from './run';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');

describe('--share on open and ask: the command line', () => {
  it('A1: --share alone means the default tunnel; --share-cmd names any tool and implies it; --share-match narrows the address', () => {
    expect(parseArgs(['open', 'r.json', '--share'])).toMatchObject({ kind: 'open', share: {} });
    expect(parseArgs(['ask', 'r.json', '--share'])).toMatchObject({ kind: 'ask', share: {} });
    expect(parseArgs(['open', 'r.json', '--share-cmd', 'bore local {port} --to bore.example.org'])).toMatchObject({ share: { command: 'bore local {port} --to bore.example.org' } });
    expect(parseArgs(['ask', 'r.json', '--share-cmd=ssh -R 80:127.0.0.1:{port} nokey@localhost.run', '--share-match', 'https://\\S+\\.lhr\\.life'])).toMatchObject({ share: { command: expect.stringContaining('{port}'), match: 'https://\\S+\\.lhr\\.life' } });
    expect(parseArgs(['open', 'r.json'])).not.toHaveProperty('share');
  });

  it('A2: a command with no {port}, a match with no command, a missing value and --share with --public-url are refused with the usage', () => {
    for (const args of [['r.json', '--share-cmd', 'mytunnel'], ['r.json', '--share-match', 'x'], ['r.json', '--share-cmd'], ['r.json', '--share', '--public-url', 'https://a.example.com'], ['r.json', '--share-cmd', 'x {port}', '--public-frame-url', 'https://b.example.com']]) {
      for (const command of ['open', 'ask']) {
        const parsed = parseArgs([command, ...args]);
        expect(parsed.kind, `${command} ${args.join(' ')}`).toBe('error');
        expect(parsed.kind === 'error' && parsed.message).toContain(`deciboard ${command}`);
      }
    }
  });

  it('A3: --share-via names services (and implies --share); an unknown name, or --share-cmd beside it, is refused', () => {
    expect(parseArgs(['open', 'r.json', '--share-via', 'tunnlgg,pinggy'])).toMatchObject({ kind: 'open', share: { via: ['tunnlgg', 'pinggy'] } });
    expect(parseArgs(['ask', 'r.json', '--share', '--share-via=cloudflare'])).toMatchObject({ kind: 'ask', share: { via: ['cloudflare'] } });
    for (const args of [['r.json', '--share-via', 'ngrok'], ['r.json', '--share-via'], ['r.json', '--share-via', 'pinggy', '--share-cmd', 'x {port}']]) {
      expect(parseArgs(['open', ...args])).toMatchObject({ kind: 'error' });
    }
  });
});

describe('--share through run()', () => {
  let dir: string;
  let roundPath: string;
  let store: ShareStore;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-share-flag-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
    store = createShareStore(join(dir, 'home'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const env = (extra: Partial<Io> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, shares: store, ...extra };
    return { io, out: () => out.join(''), err: () => err.join('') };
  };

  it('R1: open --share starts the tunnel on the board port, gives the board its address, prints a view-only link that opens it, and stops the tunnel when the board is stopped', async () => {
    const stop = vi.fn();
    const shareTunnel = vi.fn(async (_spec: unknown, port: number) => ({ url: 'https://temp-name.example.org', port, label: 'a fake tunnel', stop }));
    const o = env({ shareTunnel });
    const result = await run(['open', roundPath, '--port', '0', '--share'], o.io);
    expect(result.code).toBe(0);
    const host = result.host!;
    try {
      const port = shareTunnel.mock.calls[0][1];
      expect(port).toBeGreaterThan(1023);
      expect(host.port).toBe(port);
      expect(host.publicUrl).toBe('https://temp-name.example.org/__rb/');
      const link = /Share:\s+(\S+)/.exec(o.out())?.[1] ?? '';
      expect(link).toMatch(/^https:\/\/temp-name\.example\.org\/s\/[\w-]{20,}$/);
      const token = link.split('/s/')[1];
      expect(store.check(token, 'api-style')).toMatchObject({ ok: true, record: { access: 'view', expiry: { kind: 'days', days: 7 } } });
      expect(o.out()).toContain('a fake tunnel');
    } finally {
      await host.close();
    }
  });

  it('R2: the command and the match the person gave reach the tunnel starter, and --share-cmd needs no cloudflared', async () => {
    const shareTunnel = vi.fn(async (_spec: unknown, port: number) => ({ url: 'https://x.example.org', port, label: 'mine', stop: vi.fn() }));
    const o = env({ shareTunnel });
    const result = await run(['open', roundPath, '--port', '0', '--share-cmd', 'mytunnel {port}', '--share-match', 'https://x\\S+'], o.io);
    await result.host?.close();
    expect(shareTunnel.mock.calls[0][0]).toEqual({ command: 'mytunnel {port}', match: 'https://x\\S+' });
  });

  it('R3: when the tunnel does not start the command says why and exits 1, with no board left running', async () => {
    const o = env({ shareTunnel: async () => ({ problem: 'cloudflared is not installed.' }) });
    const result = await run(['open', roundPath, '--port', '0', '--share'], o.io);
    expect(result.code).toBe(1);
    expect(result.host).toBeUndefined();
    expect(o.err()).toContain('cloudflared is not installed.');
  });

  it('R4: without --share nothing starts a tunnel and nothing changes', async () => {
    const shareTunnel = vi.fn();
    const o = env({ shareTunnel });
    const result = await run(['open', roundPath, '--port', '0'], o.io);
    await result.host?.close();
    expect(shareTunnel).not.toHaveBeenCalled();
    expect(o.out()).not.toContain('Share:');
  });
});
