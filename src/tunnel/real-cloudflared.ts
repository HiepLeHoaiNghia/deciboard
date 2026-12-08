// plan: projects/deciboard/plans/tunnel-setup (P8). living-docs-exempt — this repo has no docs/features; README and docs/sharing.md are updated in the same change.
import { spawn } from 'node:child_process';
import { platform } from 'node:os';

import type { CloudflaredEnv } from './cloudflared-install';

/** Whether a program starts at all (`--version`), which is what "on the PATH" has to mean here. */
const starts = (program: string): Promise<boolean> =>
  new Promise((done) => {
    const child = spawn(program, ['--version'], { stdio: 'ignore' });
    child.on('error', () => done(false));
    child.on('close', (code) => done(code === 0));
  });

/** The real machine, for `main.ts` only. */
export const realCloudflared = (): CloudflaredEnv => ({
  platform: platform(),
  has: (program) => (program === 'winget' || program === 'brew' || program === 'cloudflared' ? starts(program) : Promise.resolve(false)),
  run: (program, args) =>
    new Promise((done) => {
      const child = spawn(program, args, { stdio: 'inherit' });
      child.on('error', () => done(127));
      child.on('close', (code) => done(code ?? 1));
    })
});
