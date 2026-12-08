// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { Machine } from './setup-providers';
import type { Host } from '../host/server';
import type { Gh } from './gh';
import type { RoundRefused } from '../host/round-file';
import type { CloudflaredEnv } from '../tunnel/cloudflared-install';
import type { ShareTunnel, ShareTunnelSpec } from '../tunnel/share-tunnel';
import type { ShareStore } from '../share/share-store';
import type { TunnelProcess } from '../tunnel/tunnel-run';
import type { TunnelMachine } from '../tunnel/tunnel-setup';
import type { AdminDeps } from '../registry/admin';
import type { History } from '../history/history';
import type { Registry } from '../registry/registry';

/** A signal that ends `ask`: the person pressed Ctrl+C, or the agent's own process was told to stop. */
export type Interrupt = 'SIGINT' | 'SIGTERM';

export type Io = {
  out: (text: string) => void;
  err: (text: string) => void;
  assets: { boardDir: string; pageScript: string | null };
  openBrowser: (url: string) => void;
  /** Where `ask` keeps its lock files; the OS temp folder when absent. */
  lockDir?: string;
  /** The project folder whose rule files `ask` checks against this package's rule; only `main.ts` supplies it, so a test never reads the working folder. */
  rulesDir?: string;
  /** The folder this command runs from (`dist`): `enable` uses it to print an MCP registration that works on this machine. Only `main.ts` supplies it. */
  commandDir?: string;
  /** The machine `setup` works on (home folder, programs); only `main.ts` supplies the real one, so a test never touches the user's config. */
  machine?: Machine;
  /** Calls `handler` on SIGINT or SIGTERM until the returned function is called. Only `main.ts` wires real signals. */
  interrupt?: (handler: (signal: Interrupt) => void) => () => void;
  /** Where running boards are written down; only `main.ts` supplies the real one, so a test never touches the user's `~/.deciboard`. */
  registry?: Registry;
  /** Replaces how `stop` asks a board who it is, signals a process and checks that it lives (a seam for tests). */
  admin?: Partial<Omit<AdminDeps, 'registry'>>;
  /** Where closed decisions are kept; only `main.ts` supplies the real one, so a test never writes into the user's `~/.deciboard`. */
  history?: History;
  /** The share links of this machine; only `main.ts` supplies the real one, so a test never writes into the user's `~/.deciboard`. */
  shares?: ShareStore;
  /** The machine and processes of the Cloudflare tunnel setup; only `main.ts` supplies the real ones, so a test never touches the user's `~/.cloudflared`. */
  tunnel?: { machine: TunnelMachine; proc: TunnelProcess };
  /** Starts the tunnel `--share` asks for (a seam for tests; the real one runs cloudflared or the person's command). */
  shareTunnel?: (spec: ShareTunnelSpec, port: number, options?: { program?: string }) => Promise<ShareTunnel | { problem: string }>;
  /** What `--share` and `doctor` ask of the machine about cloudflared; only `main.ts` supplies the real one. */
  cloudflared?: CloudflaredEnv;
  /** Asks the person a yes or no question; absent when there is no terminal to ask on. Only `main.ts` supplies the real one. */
  confirm?: (question: string) => Promise<boolean>;
  /** The clock, in ms (a seam for tests). */
  now?: () => number;
  /** Runs the GitHub CLI; `share --gist` is the only user. The real `gh` when absent. */
  gh?: Gh;
  /** The working folder (`skill install` writes into it); the process's when absent. */
  cwd?: string;
  /** The home folder (`skill install --global`); the user's when absent. */
  home?: string;
};

export type Result = { code: number; host?: Host; /** Something other than a board that must keep the process alive (the hub); `main.ts` closes it on Ctrl+C. */ keepAlive?: { close: () => Promise<void> } };

/** Prints a refused round (what to fix, how many problems) on stderr and says exit 1. */
export const refused = (io: Io, error: RoundRefused): Result => {
  io.err(`${error.lines.join('\n')}\n`);
  if (error.count > 0) {
    io.err(`${error.count} problem${error.count === 1 ? '' : 's'} to fix.\n`);
  }
  return { code: 1 };
};
