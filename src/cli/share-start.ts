// plan: projects/deciboard/plans/tunnel-setup (P7). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { Round } from '../core/round-types';
import { ensureCloudflared } from '../tunnel/cloudflared-install';
import { freePort, type ShareTunnel, type ShareTunnelSpec, startShareTunnel } from '../tunnel/share-tunnel';

import type { Io } from './io';

export type SharedBoard = {
  /** The public origin the board takes as `--public-url`. */
  publicUrl: string;
  port: number;
  /** Makes a view-only link of 7 days for the round and returns its address (the first link the person sends). */
  link: (round: Round) => string | undefined;
  stop: () => void;
  label: string;
};

/**
 * `--share`: starts the tunnel (cloudflared, or the command the person named) on a port the board will take, and answers the address
 * the board must be started with. Nothing has to be set up first: no account, no domain, no file.
 */
export async function startShared(spec: ShareTunnelSpec, wantedPort: number, io: Io): Promise<SharedBoard | { problem: string }> {
  let program: string | undefined;
  if (spec.command === undefined && io.cloudflared) {
    const ready = await ensureCloudflared(io.cloudflared, io.confirm, (text) => io.err(text));
    if ('problem' in ready) return ready;
    program = ready.program;
  }
  const port = wantedPort > 0 ? wantedPort : await freePort();
  const tunnel: ShareTunnel | { problem: string } = await (io.shareTunnel ?? startShareTunnel)(spec, port, { program });
  if ('problem' in tunnel) return tunnel;
  return {
    publicUrl: tunnel.url,
    port,
    label: tunnel.label,
    stop: tunnel.stop,
    link: (round) => {
      const made = io.shares?.create({ roundId: round.id, access: 'view', expiry: { kind: 'days', days: 7 } });
      return made ? `${tunnel.url}/s/${made.token}` : undefined;
    }
  };
}
