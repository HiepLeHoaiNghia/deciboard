// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { ShareTunnelSpec } from './share-tunnel';

/** A tunnel service deciboard knows how to start: the command, where its address is in what it prints, and what the person must know before trusting it with a link. */
export type Provider = {
  id: string;
  name: string;
  spec: ShareTunnelSpec;
  /** What it needs on this machine, said as the end of "It needs …". */
  needs: string;
  /** What the person gives up by using it. */
  caveat: string;
};

// BatchMode: never stop to ask a password. accept-new: trust the server's key the first time only.
const SSH = 'ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ExitOnForwardFailure=yes -o ServerAliveInterval=30';

export const PROVIDERS: readonly Provider[] = [
  {
    id: 'cloudflare',
    name: 'Cloudflare quick tunnel',
    spec: {},
    needs: 'cloudflared (a free client, no account)',
    caveat: 'Cloudflare limits how many quick tunnels one network address may ask for (HTTP 429).'
  },
  {
    id: 'tunnlgg',
    name: 'tunnl.gg',
    spec: { command: `${SSH} -tt -R 80:127.0.0.1:{port} proxy.tunnl.gg`, match: String.raw`https://[a-z0-9-]+\.tunnl\.gg` },
    needs: 'ssh (already on macOS, Linux and Windows 10 or later; no account)',
    caveat: 'a browser sees a one-time warning page that the page runs on someone\'s computer, and the tunnel closes after 24 hours (2 hours with no use).'
  },
  {
    id: 'pinggy',
    name: 'Pinggy',
    spec: { command: `${SSH} -p 443 -R0:127.0.0.1:{port} a.pinggy.io`, match: String.raw`https://[a-z0-9-]+\.free\.pinggy\.net` },
    needs: 'ssh (already on macOS, Linux and Windows 10 or later; no account)',
    caveat: 'the tunnel closes after 60 minutes, and its address contains your public IP address.'
  }
];

/** Offered, one by one, when the first service fails. */
export const FALLBACK_ORDER = ['tunnlgg', 'pinggy'] as const;

export const providerById = (id: string): Provider | undefined => PROVIDERS.find((provider) => provider.id === id);

/** `--share-via a,b,c`: the services to try, in this order, with nothing asked in between (naming them is the consent). */
export function parseVia(text: string): { ids: string[] } | { problem: string } {
  const ids = [...new Set(text.split(',').map((part) => part.trim().toLowerCase()).filter(Boolean))];
  const unknown = ids.filter((id) => !providerById(id));
  if (ids.length === 0 || unknown.length > 0) return { problem: `--share-via takes one or more of ${PROVIDERS.map((provider) => provider.id).join(', ')}, separated by commas${unknown.length > 0 ? ` (not known: ${unknown.join(', ')})` : ''}.` };
  return { ids };
}
