// @vitest-environment node
// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { localProgram, sha256Of } from '../tunnel/cloudflared-fetch';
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
    const data = Buffer.from('a program');
    const install = vi.fn(async (path: string) => void have.add(path));
    const cloudflared: CloudflaredEnv = {
      platform: 'linux',
      arch: 'x64',
      binDir: join(dir, 'bin'),
      has: async (p) => have.has(p),
      download: vi.fn(async () => data),
      install,
      asset: { name: 'fake', sha256: sha256Of(data), tgz: false, size: data.length }
    };
    const shareTunnel = vi.fn(async (_spec: unknown, port: number, _options?: { program?: string }) => ({ url: 'https://t.example.org', port, label: 'fake', stop: vi.fn() }));
    const err: string[] = [];
    const io: Io = { out: () => undefined, err: (t) => void err.push(t), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, cloudflared, confirm, shareTunnel };
    return { io, install, cloudflared, shareTunnel, err: () => err.join('') };
  };

  it('I1: the person says yes: it downloads and checks, then starts the tunnel with that copy and the board, in one command', async () => {
    const s = setup(async () => true, []);
    const result = await run(['open', roundPath, '--port', '0', '--share'], s.io);
    await result.host?.close();
    expect(result.code).toBe(0);
    expect(s.install).toHaveBeenCalledOnce();
    expect(s.shareTunnel.mock.calls[0][2]).toEqual({ program: localProgram(s.cloudflared.binDir, 'linux') });
  });

  it('I2: the person says no, or there is no terminal: nothing is downloaded, no tunnel, exit 1, and the message offers --share-cmd', async () => {
    for (const confirm of [async () => false, undefined]) {
      const s = setup(confirm, []);
      const result = await run(['open', roundPath, '--port', '0', '--share'], s.io);
      expect(result.code).toBe(1);
      expect(s.cloudflared.download).not.toHaveBeenCalled();
      expect(s.install).not.toHaveBeenCalled();
      expect(s.shareTunnel).not.toHaveBeenCalled();
      expect(s.err()).toContain('--share-cmd');
    }
  });

  it('I3: with cloudflared on the PATH it is used as it is, with nothing asked; with --share-cmd it is never looked for', async () => {
    const onPath = setup(undefined, ['cloudflared']);
    const first = await run(['open', roundPath, '--port', '0', '--share'], onPath.io);
    await first.host?.close();
    expect(first.code).toBe(0);
    expect(onPath.shareTunnel.mock.calls[0][2]).toEqual({ program: 'cloudflared' });
    const custom = setup(async () => true, []);
    const second = await run(['open', roundPath, '--port', '0', '--share-cmd', 'mytunnel {port}'], custom.io);
    await second.host?.close();
    expect(custom.cloudflared.download).not.toHaveBeenCalled();
    expect(custom.shareTunnel).toHaveBeenCalledOnce();
  });
});
