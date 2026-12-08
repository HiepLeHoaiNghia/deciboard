// @vitest-environment node
// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CloudflaredEnv } from '../tunnel/cloudflared-install';

import type { Io } from './io';
import { run } from './run';

describe('--share when cloudflared is not there', () => {
  let dir: string;
  let roundPath: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-share-install-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json'), roundPath);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const setup = (confirm: Io['confirm'], present: string[]) => {
    const have = new Set(present);
    const installed = vi.fn(async () => {
      have.add('cloudflared');
      return 0;
    });
    const cloudflared: CloudflaredEnv = { platform: 'darwin', has: async (p) => have.has(p), run: installed };
    const shareTunnel = vi.fn(async (_spec: unknown, port: number) => ({ url: 'https://t.example.org', port, label: 'fake', stop: vi.fn() }));
    const err: string[] = [];
    const io: Io = { out: () => undefined, err: (t) => void err.push(t), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, cloudflared, confirm, shareTunnel };
    return { io, installed, shareTunnel, err: () => err.join('') };
  };

  it('I1: the person says yes: it installs, then starts the tunnel and the board, in one command', async () => {
    const s = setup(async () => true, ['brew']);
    const result = await run(['open', roundPath, '--port', '0', '--share'], s.io);
    await result.host?.close();
    expect(result.code).toBe(0);
    expect(s.installed).toHaveBeenCalledExactlyOnceWith('brew', ['install', 'cloudflared']);
    expect(s.shareTunnel).toHaveBeenCalledOnce();
  });

  it('I2: the person says no, or there is no terminal: nothing is installed, no tunnel, exit 1, and the message offers --share-cmd', async () => {
    for (const confirm of [async () => false, undefined]) {
      const s = setup(confirm, ['brew']);
      const result = await run(['open', roundPath, '--port', '0', '--share'], s.io);
      expect(result.code).toBe(1);
      expect(s.installed).not.toHaveBeenCalled();
      expect(s.shareTunnel).not.toHaveBeenCalled();
      expect(s.err()).toContain('--share-cmd');
    }
  });

  it('I3: with --share-cmd cloudflared is never looked for or installed', async () => {
    const s = setup(async () => true, []);
    const result = await run(['open', roundPath, '--port', '0', '--share-cmd', 'mytunnel {port}'], s.io);
    await result.host?.close();
    expect(s.installed).not.toHaveBeenCalled();
    expect(s.shareTunnel).toHaveBeenCalledOnce();
  });
});
