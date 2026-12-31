// A made-up machine for tests: files in memory and a cloudflared that answers the way the real one does. Not shipped (no import from the commands).
// living-docs-exempt — test helper; docs/sharing.md is updated in the same change.
import { join } from 'node:path';

import type { TunnelProcess } from './tunnel-run';
import type { TunnelMachine } from './tunnel-setup';

export const TUNNEL_ID = '11111111-2222-3333-4444-555555555555';

/** The made-up home, and a path in it written the way the system running the test writes paths (a `/` on Linux and macOS, a `\` on Windows). */
export const HOME = join('/home', 'p');
export const inHome = (...parts: string[]): string => join(HOME, ...parts);

export type FakeStart = { installed?: boolean; cert?: boolean; tunnel?: boolean; credentials?: boolean; dns?: 'ok' | 'exists' | 'fail'; loginWorks?: boolean };

export function fakeTunnel(start: FakeStart = {}) {
  const opts = { installed: true, cert: false, tunnel: false, credentials: true, dns: 'ok', loginWorks: true, ...start };
  const files = new Map<string, string>();
  const asked: string[] = [];
  const machine: TunnelMachine = {
    platform: 'darwin',
    home: HOME,
    stateDir: inHome('.deciboard'),
    exists: (path) => files.has(path),
    read: (path) => files.get(path),
    write: (path, text) => void files.set(path, text),
    run: async (args) => {
      asked.push(args.join(' '));
      if (!opts.installed) return { code: 127, stdout: '', stderr: 'not found' };
      const [a, b] = args;
      if (a === '--version') return { code: 0, stdout: 'cloudflared version 2026.10.0\n', stderr: '' };
      // Real cloudflared prints `null`, not `[]`, when no tunnel has that name.
      if (a === 'tunnel' && b === 'list') return { code: 0, stdout: JSON.stringify(opts.tunnel ? [{ id: TUNNEL_ID, name: 'deciboard' }] : null), stderr: '' };
      if (a === 'tunnel' && b === 'create') {
        opts.tunnel = true;
        if (opts.credentials) files.set(inHome('.cloudflared', `${TUNNEL_ID}.json`), '{}');
        return { code: 0, stdout: `Created tunnel deciboard with id ${TUNNEL_ID}\n`, stderr: '' };
      }
      if (a === 'tunnel' && b === 'route') {
        return opts.dns === 'ok' ? { code: 0, stdout: 'Added CNAME', stderr: '' } : opts.dns === 'exists' ? { code: 1, stdout: '', stderr: 'An A, AAAA, or CNAME record with that host already exists.' } : { code: 1, stdout: '', stderr: 'zone not found' };
      }
      return { code: 1, stdout: '', stderr: 'unexpected' };
    },
    login: async () => {
      if (opts.loginWorks) files.set(inHome('.cloudflared', 'cert.pem'), 'cert');
      return opts.loginWorks;
    }
  };
  if (opts.cert) files.set(inHome('.cloudflared', 'cert.pem'), 'cert');
  if (opts.tunnel && opts.credentials) files.set(inHome('.cloudflared', `${TUNNEL_ID}.json`), '{}');
  return { machine, files, asked, opts };
}

export function fakeProcess(alive: Set<number> = new Set()): TunnelProcess & { spawned: string[][] } {
  const spawned: string[][] = [];
  return {
    spawned,
    spawn: (args) => {
      spawned.push(args);
      alive.add(4242);
      return 4242;
    },
    alive: (pid) => alive.has(pid),
    kill: (pid) => alive.delete(pid),
    foreground: async () => 0
  };
}
