// plan: projects/deciboard/plans/tunnel-setup (P8). living-docs-exempt — this repo has no docs/features; README and docs/sharing.md are updated in the same change.
import { spawn } from 'node:child_process';
import { chmod, mkdir, rename, writeFile } from 'node:fs/promises';
import { arch, homedir, platform } from 'node:os';
import { dirname, join } from 'node:path';

import type { CloudflaredEnv } from './cloudflared-install';

/** Whether a program starts at all (`--version`), which is what "on the PATH" has to mean here. */
const starts = (program: string): Promise<boolean> =>
  new Promise((done) => {
    const child = spawn(program, ['--version'], { stdio: 'ignore' });
    child.on('error', () => done(false));
    child.on('close', (code) => done(code === 0));
  });

const MAX_BYTES = 120_000_000;
const ALLOWED = 'https://github.com/cloudflare/cloudflared/releases/download/';

/** An https GET that follows redirects (GitHub sends a download to its own storage), with a size limit; only Cloudflare's release address is asked for. */
async function download(url: string): Promise<Buffer> {
  if (!url.startsWith(ALLOWED)) throw new Error('not a cloudflared release address');
  const reply = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(300_000) });
  if (!reply.ok) throw new Error(`the server answered ${reply.status}`);
  const bytes = Buffer.from(await reply.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error('the file is larger than expected');
  return bytes;
}

/** The real machine, for `main.ts` only. The copy goes in `$DECIBOARD_HOME/bin` (default `~/.deciboard/bin`), owned by the person, no `sudo`. */
export function realCloudflared(env: NodeJS.ProcessEnv = process.env): CloudflaredEnv {
  return {
    platform: platform(),
    arch: arch(),
    binDir: join(env.DECIBOARD_HOME || join(homedir(), '.deciboard'), 'bin'),
    has: starts,
    download,
    install: async (path, data) => {
      await mkdir(dirname(path), { recursive: true });
      const part = `${path}.part`;
      await writeFile(part, data, { mode: 0o755 });
      await chmod(part, 0o755);
      await rename(part, path);
    }
  };
}
