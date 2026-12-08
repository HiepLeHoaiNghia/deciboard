// plan: projects/deciboard/plans/tunnel-setup (P8). living-docs-exempt — this repo has no docs/features; README and docs/sharing.md are updated in the same change.
import { type Asset, assetFor, assetUrl, CLOUDFLARED_VERSION, fetchCloudflared, type FetchEnv, localProgram, megabytes } from './cloudflared-fetch';

/** What `--share` and `doctor` need from the machine, as a seam: a test runs with no cloudflared, no network and no package manager. */
export interface CloudflaredEnv extends FetchEnv {
  /** Whether a program starts (a name on the PATH, or a path). */
  has: (program: string) => Promise<boolean>;
  /** The download this machine takes, when it is not the one pinned for its platform and architecture (a test gives its own). */
  asset?: Asset;
}

/** The pinned download for this machine, if there is one. */
export const pinnedFor = (env: Pick<CloudflaredEnv, 'platform' | 'arch' | 'asset'>): Asset | undefined => env.asset ?? assetFor(env.platform, env.arch);

export type InstallPlan = { command: [string, ...string[]]; text: string } | { manual: string };

const DOWNLOADS = 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/';

/**
 * What the person can run themselves instead: the one command of a package manager they already have (never `sudo`, never a script
 * from the net), or a page to read. Only used to say it; deciboard's own download is the way it offers.
 */
export async function installPlan(env: Pick<CloudflaredEnv, 'platform' | 'has'>): Promise<InstallPlan> {
  if (env.platform === 'win32' && (await env.has('winget'))) return { command: ['winget', 'install', '--id', 'Cloudflare.cloudflared', '-e'], text: 'winget install --id Cloudflare.cloudflared -e' };
  if ((env.platform === 'darwin' || env.platform === 'linux') && (await env.has('brew'))) return { command: ['brew', 'install', 'cloudflared'], text: 'brew install cloudflared' };
  return { manual: `Install cloudflared from ${DOWNLOADS}` };
}

const alternatives = async (env: CloudflaredEnv): Promise<string> => {
  const plan = await installPlan(env);
  return `Or: ${'command' in plan ? `run \`${plan.text}\`` : plan.manual.charAt(0).toLowerCase() + plan.manual.slice(1)}, or give your own tunnel with --share-cmd "<command with {port}>".`;
};

/** The cloudflared to run: the one on the PATH, else deciboard's own copy, else the person is asked and it is downloaded. */
export async function ensureCloudflared(env: CloudflaredEnv, confirm: ((question: string) => Promise<boolean>) | undefined, say: (text: string) => void): Promise<{ ok: true; program: string } | { problem: string }> {
  if (await env.has('cloudflared')) return { ok: true, program: 'cloudflared' };
  const own = localProgram(env.binDir, env.platform);
  if (await env.has(own)) return { ok: true, program: own };

  const asset = pinnedFor(env);
  if (!asset) return { problem: `cloudflared is not installed, and deciboard has no download for ${env.platform}/${env.arch}. ${await alternatives(env)}` };
  if (!confirm) return { problem: `cloudflared is not installed, and there is no terminal to ask on, so nothing was downloaded. Run \`deciboard open … --share\` in a terminal to be asked. ${await alternatives(env)}` };
  const yes = await confirm(
    `--share needs cloudflared (a free tunnel client, no account).\nDownload version ${CLOUDFLARED_VERSION} (${megabytes(asset)} MB) from ${assetUrl(asset)}\ninto ${env.binDir}, and check its sha256 before it is used?\n`
  );
  if (!yes) return { problem: `Not downloaded. ${await alternatives(env)}` };
  say(`Downloading cloudflared ${CLOUDFLARED_VERSION}…\n`);
  const fetched = await fetchCloudflared(env, asset);
  if ('problem' in fetched) return { problem: `${fetched.problem}\n${await alternatives(env)}` };
  if (!(await env.has(fetched.program))) return { problem: `${fetched.program} was written but does not start on this machine. ${await alternatives(env)}` };
  say(`Installed ${fetched.program} (sha256 matched).\n`);
  return { ok: true, program: fetched.program };
}
