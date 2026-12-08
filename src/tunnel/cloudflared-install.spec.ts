// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
import { describe, expect, it, vi } from 'vitest';

import { type CloudflaredEnv, ensureCloudflared, installPlan } from './cloudflared-install';

const machine = (platform: string, present: string[], runCode = 0) => {
  const have = new Set(present);
  const run = vi.fn(async (program: string) => {
    if (runCode === 0 && (program === 'brew' || program === 'winget')) have.add('cloudflared');
    return runCode;
  });
  const env: CloudflaredEnv = { platform, has: async (program) => have.has(program), run };
  return { env, run };
};

describe('which command installs cloudflared', () => {
  it('P1: brew on macOS and Linux, winget on Windows; never sudo; no package manager means a page to read', async () => {
    expect(await installPlan({ platform: 'darwin', has: async (p) => p === 'brew' })).toMatchObject({ text: 'brew install cloudflared' });
    expect(await installPlan({ platform: 'linux', has: async (p) => p === 'brew' })).toMatchObject({ text: 'brew install cloudflared' });
    expect(await installPlan({ platform: 'win32', has: async (p) => p === 'winget' })).toMatchObject({ text: 'winget install --id Cloudflare.cloudflared -e' });
    for (const platform of ['darwin', 'linux', 'win32']) {
      const plan = await installPlan({ platform, has: async () => false });
      expect('manual' in plan && plan.manual).toContain('--share-cmd');
    }
  });
});

describe('ensuring cloudflared before --share', () => {
  it('E1: already installed: nothing is asked and nothing is run', async () => {
    const { env, run } = machine('darwin', ['cloudflared', 'brew']);
    const confirm = vi.fn();
    expect(await ensureCloudflared(env, confirm, () => undefined)).toEqual({ ok: true });
    expect(confirm).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it('E2: missing: it names the command and asks; only a yes installs, and then it goes on', async () => {
    const { env, run } = machine('darwin', ['brew']);
    const confirm = vi.fn(async () => true);
    const said: string[] = [];
    expect(await ensureCloudflared(env, confirm, (text) => said.push(text))).toEqual({ ok: true });
    const asked = (confirm.mock.calls as unknown as string[][])[0][0];
    expect(asked).toContain('brew install cloudflared');
    expect(run).toHaveBeenCalledExactlyOnceWith('brew', ['install', 'cloudflared']);
    expect(said.join('')).toContain('Running: brew install cloudflared');
  });

  it('E3: a no installs nothing and says how to do it later or to use another tunnel', async () => {
    const { env, run } = machine('darwin', ['brew']);
    const result = await ensureCloudflared(env, async () => false, () => undefined);
    expect('problem' in result && result.problem).toMatch(/brew install cloudflared.*--share-cmd/s);
    expect(run).not.toHaveBeenCalled();
  });

  it('E4: no terminal to ask on: nothing is installed, the message names the command', async () => {
    const { env, run } = machine('darwin', ['brew']);
    const result = await ensureCloudflared(env, undefined, () => undefined);
    expect('problem' in result && result.problem).toContain('no terminal to ask on');
    expect(run).not.toHaveBeenCalled();
  });

  it('E5: no package manager: a page to read, nothing asked; an install that fails is reported with its exit code', async () => {
    const none = machine('linux', []);
    const confirm = vi.fn();
    const manual = await ensureCloudflared(none.env, confirm, () => undefined);
    expect('problem' in manual && manual.problem).toContain('developers.cloudflare.com');
    expect(confirm).not.toHaveBeenCalled();
    const broken = machine('darwin', ['brew'], 1);
    const failed = await ensureCloudflared(broken.env, async () => true, () => undefined);
    expect('problem' in failed && failed.problem).toMatch(/did not finish \(exit 1\)/);
  });
});
