// plan: projects/deciboard/plans/tunnel-setup (P8). living-docs-exempt — this repo has no docs/features; README and docs/sharing.md are updated in the same change.

/** What `--share` needs from the machine, as a seam: a test runs with no cloudflared and no package manager. */
export interface CloudflaredEnv {
  platform: string;
  /** Whether a program is on the PATH. */
  has: (program: string) => Promise<boolean>;
  /** Runs a program with the terminal (the person sees the package manager's own output); resolves with its exit code. */
  run: (program: string, args: string[]) => Promise<number>;
}

export type InstallPlan = { command: [string, ...string[]]; text: string } | { manual: string };

const DOWNLOADS = 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/';

/**
 * The one command that installs cloudflared with a package manager the person already has. Never `sudo`, never a downloaded script:
 * when there is no such package manager the answer is a page to read, and the person does it.
 */
export async function installPlan(env: Pick<CloudflaredEnv, 'platform' | 'has'>): Promise<InstallPlan> {
  if (env.platform === 'win32' && (await env.has('winget'))) return { command: ['winget', 'install', '--id', 'Cloudflare.cloudflared', '-e'], text: 'winget install --id Cloudflare.cloudflared -e' };
  if ((env.platform === 'darwin' || env.platform === 'linux') && (await env.has('brew'))) return { command: ['brew', 'install', 'cloudflared'], text: 'brew install cloudflared' };
  return { manual: `Install cloudflared from ${DOWNLOADS}, or give your own tunnel: --share-cmd "<command with {port}>".` };
}

/**
 * Makes sure `cloudflared` can be started. When it is missing it says what it would run and asks first; nothing is installed without
 * a yes (and with no terminal to ask on, nothing is installed: the message names the command instead).
 */
export async function ensureCloudflared(env: CloudflaredEnv, confirm: ((question: string) => Promise<boolean>) | undefined, say: (text: string) => void): Promise<{ ok: true } | { problem: string }> {
  if (await env.has('cloudflared')) return { ok: true };
  const plan = await installPlan(env);
  if ('manual' in plan) return { problem: `cloudflared is not installed. ${plan.manual}` };
  if (!confirm) return { problem: `cloudflared is not installed, and there is no terminal to ask on. Run \`${plan.text}\` yourself, or give your own tunnel: --share-cmd "<command with {port}>".` };
  if (!(await confirm(`--share needs cloudflared (a free tunnel client, no account). Install it now with \`${plan.text}\`?\n`))) {
    return { problem: `Not installed. Run \`${plan.text}\` when you want it, or give your own tunnel: --share-cmd "<command with {port}>".` };
  }
  say(`Running: ${plan.text}\n`);
  const [program, ...args] = plan.command;
  const code = await env.run(program, args);
  if (code !== 0 || !(await env.has('cloudflared'))) return { problem: `\`${plan.text}\` did not finish (exit ${code}), or cloudflared is still not on the PATH. Fix that, then run this again.` };
  return { ok: true };
}
