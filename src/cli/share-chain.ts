// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { ensureCloudflared } from '../tunnel/cloudflared-install';
import { FALLBACK_ORDER, providerById, type Provider } from '../tunnel/providers';
import { startShareTunnel, type ShareTunnel, type ShareTunnelSpec } from '../tunnel/share-tunnel';

import type { Io } from './io';

type Step = { provider: Provider; /** Ask the person first: deciboard chose this service, they did not name it. */ ask: boolean };

const stepsFor = (spec: ShareTunnelSpec): Step[] => {
  if (spec.command !== undefined) {
    const { via: _via, ...own } = spec;
    return [{ provider: { id: 'own', name: 'your command', spec: own, needs: '', caveat: '' }, ask: false }];
  }
  if (spec.via) return spec.via.map((id) => ({ provider: providerById(id)!, ask: false }));
  return [{ provider: providerById('cloudflare')!, ask: false }, ...FALLBACK_ORDER.map((id) => ({ provider: providerById(id)!, ask: true }))];
};

/**
 * Starts the tunnel `--share` asks for. With the default (no `--share-cmd`, no `--share-via`) it is Cloudflare's quick tunnel and, when that fails
 * (HTTP 429, no download, no network), the other services are offered one by one in a terminal; a service the person never named is never started
 * without a yes, because two of them download or run something from the internet. With no terminal nothing is chosen for them: the message names the flag.
 */
export async function startTunnelChain(spec: ShareTunnelSpec, port: number, io: Io): Promise<ShareTunnel | { problem: string }> {
  const steps = stepsFor(spec);
  const start = io.shareTunnel ?? startShareTunnel;
  let problem = '';
  for (const [at, step] of steps.entries()) {
    if (at > 0) {
      if (step.ask) {
        if (!io.confirm) break;
        io.err(`${problem}\n`);
        const { name, needs, caveat } = step.provider;
        if (!(await io.confirm(`Try ${name} instead?\nIt needs ${needs}; ${caveat}\nThe link then goes through its servers, not Cloudflare's.\n`))) continue;
      } else io.err(`${problem}\nTrying ${step.provider.name}…\n`);
    }
    let program: string | undefined;
    if (step.provider.id === 'cloudflare' && io.cloudflared) {
      const ready = await ensureCloudflared(io.cloudflared, io.confirm, (text) => io.err(text));
      if ('problem' in ready) {
        problem = ready.problem;
        continue;
      }
      program = ready.program;
    }
    const tunnel = await start(step.provider.spec, port, { program });
    if (!('problem' in tunnel)) {
      if (at > 0) io.err(`Using ${step.provider.name}.\n`);
      return tunnel;
    }
    problem = tunnel.problem;
  }
  const chosen = spec.command === undefined && !spec.via;
  return { problem: chosen ? `${problem}\nTo try another service now: --share-via ${FALLBACK_ORDER.join(' | ')} (or a list, tried in order: --share-via cloudflare,tunnlgg).` : problem };
}
