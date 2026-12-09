// plan: projects/deciboard/plans/tunnel-setup (P7). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';

import { parsePublicOrigin } from '../host/public-origins';

import { explainTunnelFailure } from './tunnel-failure';

/** Which tunnel to start: the default (cloudflared, no account), or any command that prints the public address of what it forwards. */
export type ShareTunnelSpec = {
  /** A shell command; `{port}` is the port of the board. It must keep running and print its public https address. */
  command?: string;
  /** A regular expression for that address in what the command prints (default: the first https address). */
  match?: string;
  /** `--share-via`: the services to try, in this order; read by the CLI, never by the starter itself. */
  via?: string[];
};

export interface ShareTunnel {
  /** The public origin (`https://...`), as the board takes it for `--public-url`. */
  url: string;
  port: number;
  /** What was started, for the person to read. */
  label: string;
  stop: () => void;
}

type Spawn = (command: string, args: string[]) => ChildProcess;
const DEFAULT_MATCH = String.raw`https://[^\s"'<>)]+`;
/**
 * The address cloudflared prints for a quick tunnel. It also prints links to its terms and docs, and, when it cannot reach Cloudflare (a machine with
 * no CA certificates, a proxy), the address of Cloudflare's own API (`api.trycloudflare.com`) inside the error: none of those is the tunnel.
 */
const QUICK_MATCH = String.raw`https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com`;

/** A free port of this machine, for a board that was not given one. */
export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

/**
 * Starts the tunnel that gives the board a public address and waits until that address is printed. With no command it is
 * `cloudflared tunnel --url` (a quick tunnel: no account, no domain, a new address every run). With one it is whatever the person
 * names, so nothing here ties deciboard to a vendor: any tool that forwards a port and prints an https address will do.
 */
export async function startShareTunnel(spec: ShareTunnelSpec, port: number, options: { timeoutMs?: number; spawn?: Spawn; platform?: string; /** The cloudflared to run (a path, when deciboard downloaded its own). */ program?: string } = {}): Promise<ShareTunnel | { problem: string }> {
  const spawn = options.spawn ?? ((command, args) => nodeSpawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }));
  const custom = spec.command !== undefined;
  const [command, args] = custom
    ? (options.platform ?? process.platform) === 'win32'
      ? ['cmd', ['/c', spec.command!.replaceAll('{port}', String(port))]]
      : ['sh', ['-c', spec.command!.replaceAll('{port}', String(port))]]
    : // http2 (TCP 7844) rather than cloudflared's default QUIC (UDP 7844): many networks (offices, VPNs, some Docker hosts) drop UDP, and then the tunnel never connects while the address was already printed (a link that answers 530 and never says why). Measured in a clean container: QUIC never connected in 2.5 minutes, http2 registered in a few seconds.
      [options.program ?? 'cloudflared', ['tunnel', '--protocol', 'http2', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`]];
  let pattern: RegExp;
  try {
    pattern = new RegExp(spec.match ?? (custom ? DEFAULT_MATCH : QUICK_MATCH));
  } catch {
    return { problem: `--share-match "${spec.match}" is not a regular expression.` };
  }
  const label = custom ? spec.command!.replaceAll('{port}', String(port)) : `cloudflared quick tunnel to port ${port}`;

  /**
   * The tunnel must not outlive the board: it ends when the process exits, and when the process is told to stop (Ctrl+C, `deciboard stop`,
   * the terminal window closing) and nothing else handles that signal. A command that handles it itself (`ask`) stops the tunnel on its own
   * way out. A board that is killed outright (SIGKILL) cannot clean up: its tunnel then has nothing behind it and is harmless, but `pkill cloudflared` ends it.
   */
  const endWith = (stop: () => void) => {
    process.once('exit', stop);
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
      if (process.listenerCount(signal) > 0) continue;
      process.once(signal, () => {
        stop();
        process.kill(process.pid, signal);
      });
    }
  };
  return new Promise((resolve) => {
    const child = spawn(command, args);
    let seen = '';
    let done = false;
    const stop = () => {
      if (!child.killed) child.kill('SIGTERM');
    };
    const finish = (result: ShareTunnel | { problem: string }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if ('problem' in result) stop();
      else endWith(stop);
      resolve(result);
    };
    const timer = setTimeout(() => finish({ problem: `No public address from "${label}" in ${Math.round((options.timeoutMs ?? 45_000) / 1000)} s. It printed:\n${seen.trim().slice(-400)}` }), options.timeoutMs ?? 45_000);
    const read = (chunk: Buffer) => {
      seen += chunk.toString('utf8');
      const found = pattern.exec(seen)?.[0];
      if (!found || done) return;
      const origin = parsePublicOrigin(found, 'the address of the tunnel');
      if ('problem' in origin || !origin.origin.startsWith('https://')) {
        finish({ problem: `"${label}" printed ${found}, which is not an https address: a link over plain http would send its token in the clear.` });
      } else {
        finish({ url: origin.origin, port, label, stop });
      }
    };
    child.stdout?.on('data', read);
    child.stderr?.on('data', read);
    child.on('error', (error: NodeJS.ErrnoException) =>
      finish({ problem: error.code === 'ENOENT' ? (custom ? `Could not start "${label}".` : 'cloudflared is not installed. Install it (brew install cloudflared), or give your own tunnel: --share-cmd "<command with {port}>".') : `Could not start "${label}": ${error.message}` })
    );
    child.on('exit', (code) => {
      const printed = seen.trim().slice(-400);
      const advice = custom ? undefined : explainTunnelFailure(seen);
      finish({ problem: advice ? `${advice}\n\n(cloudflared ended with code ${code ?? '?'} and printed:\n${printed})` : `"${label}" ended (code ${code ?? '?'}) before it printed a public address. It printed:\n${printed}` });
    });
  });
}
