// @vitest-environment node
// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
// Reaches github.com: it runs only when DECIBOARD_LIVE=1 (the CI job "cloudflared download matches its pin"), never in a normal test run.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { realCloudflared } from './real-cloudflared';
import { assetFor, CLOUDFLARED_VERSION, fetchCloudflared } from './cloudflared-fetch';

const live = process.env.DECIBOARD_LIVE === '1';
const work = mkdtempSync(join(tmpdir(), 'deci-cf-live-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe.skipIf(!live)('the pinned cloudflared, from Cloudflare, on this system', () => {
  it('L1: it downloads, matches the sha256 written in the code, is installed and starts with the pinned version', async () => {
    const env = { ...realCloudflared({ DECIBOARD_HOME: work }) };
    expect(assetFor(env.platform, env.arch), `no pinned download for ${env.platform}/${env.arch}`).toBeDefined();
    const fetched = await fetchCloudflared(env);
    expect(fetched).toHaveProperty('program');
    if (!('program' in fetched)) return;
    expect(await env.has(fetched.program)).toBe(true);
    const out = spawnSync(fetched.program, ['--version'], { encoding: 'utf8' }).stdout;
    expect(out).toContain(`version ${CLOUDFLARED_VERSION}`);
  }, 300_000);
});
