// plan: projects/deciboard/plans/tunnel-setup (P2). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { type TunnelMachine, paths } from './tunnel-setup';

/** The process side of a tunnel that was set up: start it in the background, ask whether it runs, stop it. */
export interface TunnelProcess {
  /** `cloudflared tunnel --config <file> run <name>` in the background, output to the log file; the pid, or undefined when it did not start. */
  spawn: (args: string[], logPath: string) => number | undefined;
  alive: (pid: number) => boolean;
  kill: (pid: number) => boolean;
  /** The same command in the foreground, with the terminal; resolves with its exit code. */
  foreground: (args: string[]) => Promise<number>;
}

export type TunnelState = { configured: boolean; running: boolean; pid?: number; hostname?: string; name?: string; port?: number; log: string };

const runArgs = (m: TunnelMachine, name: string) => ['tunnel', '--no-autoupdate', '--config', paths(m).config, 'run', name];
const pidOf = (m: TunnelMachine): number | undefined => {
  const pid = Number(m.read(paths(m).pid));
  return Number.isInteger(pid) && pid > 0 ? pid : undefined;
};

export function tunnelState(m: TunnelMachine, proc: TunnelProcess): TunnelState {
  const saved = (() => {
    try {
      return JSON.parse(m.read(paths(m).settings) ?? '{}') as { hostname?: string; name?: string; port?: number };
    } catch {
      return {};
    }
  })();
  const pid = pidOf(m);
  return { configured: m.exists(paths(m).config), running: pid !== undefined && proc.alive(pid), pid, ...saved, log: paths(m).log };
}

export function startTunnel(m: TunnelMachine, proc: TunnelProcess): { ok: boolean; say: string; state: TunnelState } {
  const state = tunnelState(m, proc);
  if (!state.configured || !state.name) return { ok: false, say: 'The tunnel is not set up: run `deciboard tunnel setup --hostname <address>` first.', state };
  if (state.running) return { ok: true, say: `The tunnel already runs (pid ${state.pid}).`, state };
  const pid = proc.spawn(runArgs(m, state.name), paths(m).log);
  if (pid === undefined) return { ok: false, say: 'cloudflared did not start.', state };
  m.write(paths(m).pid, `${pid}\n`);
  return { ok: true, say: `The tunnel runs in the background (pid ${pid}); its log is ${paths(m).log}. Stop it with: deciboard tunnel stop`, state: tunnelState(m, proc) };
}

export function stopTunnel(m: TunnelMachine, proc: TunnelProcess): { ok: boolean; say: string } {
  const pid = pidOf(m);
  if (pid === undefined || !proc.alive(pid)) return { ok: true, say: 'The tunnel does not run.' };
  return proc.kill(pid) ? { ok: true, say: `Stopped the tunnel (pid ${pid}).` } : { ok: false, say: `Could not stop pid ${pid}.` };
}

/** The foreground command for `deciboard tunnel run`. */
export const foregroundArgs = (m: TunnelMachine, name: string): string[] => runArgs(m, name);
