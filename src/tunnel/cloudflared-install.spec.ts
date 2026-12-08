// @vitest-environment node
// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
import { describe, expect, it, vi } from 'vitest';

import { localProgram, sha256Of } from './cloudflared-fetch';
import { type CloudflaredEnv, ensureCloudflared, installPlan } from './cloudflared-install';

const OWN = (platform: string) => localProgram('/home/p/.deciboard/bin', platform);

/** A machine in memory. `programs` are what starts; the download gives `bytes`, and the machine's pinned asset is replaced by the test's. */
const machine = (platform: string, programs: string[], arch = 'x64') => {
  const have = new Set(programs);
  const install = vi.fn(async (path: string) => void have.add(path));
  const download = vi.fn(async () => Buffer.from('x'));
  const env: CloudflaredEnv = { platform, arch, binDir: '/home/p/.deciboard/bin', has: async (p) => have.has(p), download, install };
  return { env, install, download, have };
};

describe('what the person can run instead', () => {
  it('P1: brew on macOS and Linux, winget on Windows, else a page to read; never sudo', async () => {
    expect(await installPlan({ platform: 'darwin', has: async (p) => p === 'brew' })).toMatchObject({ text: 'brew install cloudflared' });
    expect(await installPlan({ platform: 'linux', has: async (p) => p === 'brew' })).toMatchObject({ text: 'brew install cloudflared' });
    expect(await installPlan({ platform: 'win32', has: async (p) => p === 'winget' })).toMatchObject({ text: 'winget install --id Cloudflare.cloudflared -e' });
    for (const platform of ['darwin', 'linux', 'win32']) expect(await installPlan({ platform, has: async () => false })).toHaveProperty('manual');
  });
});

describe('ensuring cloudflared before --share', () => {
  it('E1: on the PATH, or deciboard\'s own copy is there: nothing is asked or downloaded', async () => {
    const onPath = machine('darwin', ['cloudflared']);
    const confirm = vi.fn();
    expect(await ensureCloudflared(onPath.env, confirm, () => undefined)).toEqual({ ok: true, program: 'cloudflared' });
    const own = machine('linux', [OWN('linux')]);
    expect(await ensureCloudflared(own.env, confirm, () => undefined)).toEqual({ ok: true, program: OWN('linux') });
    expect(confirm).not.toHaveBeenCalled();
    expect(onPath.download).not.toHaveBeenCalled();
    expect(own.download).not.toHaveBeenCalled();
  });

  it('E2: missing: it says what, where from, how big and where to, and asks; a yes with a wrong download installs nothing', async () => {
    const m = machine('linux', []);
    const asked: string[] = [];
    const result = await ensureCloudflared(m.env, async (q) => (asked.push(q), true), () => undefined);
    expect(asked[0]).toMatch(/Download version \d.*40 MB.*github\.com\/cloudflare\/cloudflared\/releases\/download\/.*cloudflared-linux-amd64.*check its sha256/s);
    expect(m.download).toHaveBeenCalledOnce();
    expect('problem' in result && result.problem).toMatch(/not the file deciboard expects/);
    expect(m.install).not.toHaveBeenCalled();
    expect('problem' in result && result.problem).toMatch(/--share-cmd/);
  });

  it('E3: a no downloads nothing and names the other ways (package manager command or page, and --share-cmd)', async () => {
    const m = machine('darwin', ['brew']);
    const result = await ensureCloudflared(m.env, async () => false, () => undefined);
    expect('problem' in result && result.problem).toMatch(/brew install cloudflared.*--share-cmd/s);
    expect(m.download).not.toHaveBeenCalled();
  });

  it('E4: no terminal to ask on: nothing is downloaded and the message says to run it in a terminal', async () => {
    const m = machine('linux', []);
    const result = await ensureCloudflared(m.env, undefined, () => undefined);
    expect('problem' in result && result.problem).toMatch(/no terminal to ask on.*in a terminal/s);
    expect(m.download).not.toHaveBeenCalled();
  });

  it('E5: a machine with no pinned download (32-bit) is not asked: it gets the other ways', async () => {
    const m = machine('linux', [], 'ia32');
    const confirm = vi.fn();
    const result = await ensureCloudflared(m.env, confirm, () => undefined);
    expect('problem' in result && result.problem).toMatch(/no download for linux\/ia32.*--share-cmd/s);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('E6: a yes with a download that matches installs deciboard\'s own copy, checks that it starts, and that path is what runs', async () => {
    const data = Buffer.from('program');
    const m = machine('linux', []);
    const said: string[] = [];
    m.env.asset = { name: 'fake', sha256: sha256Of(data), tgz: false, size: data.length };
    m.download.mockResolvedValueOnce(data);
    const result = await ensureCloudflared(m.env, async () => true, (text) => said.push(text));
    expect(result).toEqual({ ok: true, program: OWN('linux') });
    expect(m.install).toHaveBeenCalledExactlyOnceWith(OWN('linux'), data);
    expect(said.join('')).toMatch(/Downloading cloudflared.*Installed .*sha256 matched/s);
    expect(await ensureCloudflared(m.env, undefined, () => undefined)).toEqual({ ok: true, program: OWN('linux') });
    expect(m.download).toHaveBeenCalledOnce();
  });
});
