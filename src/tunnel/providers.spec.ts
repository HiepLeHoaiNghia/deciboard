// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { PROVIDERS, parseVia, providerById } from './providers';

const addressIn = (id: string, printed: string) => {
  const match = providerById(id)?.spec.match;
  if (!match) throw new Error(`${id} has no match`);
  return new RegExp(match).exec(printed)?.[0];
};

describe('the services deciboard can start', () => {
  it('P1: every service with a command forwards {port}, and its address pattern takes the tunnel and not the links printed beside it (the real output of each)', () => {
    expect(addressIn('pinggy', [
      'You are not authenticated.',
      'Your tunnel will expire in 60 minutes. Upgrade to Pinggy Pro to get unrestricted tunnels. https://dashboard.pinggy.io',
      'https://eqonb-116-103-22-198.free.pinggy.net',
      'https://fiirq-116-103-22-198.run.pinggy-free.link'
    ].join('\n'))).toBe('https://eqonb-116-103-22-198.free.pinggy.net');
    expect(addressIn('tunnlgg', [
      '  URL      https://silent-valley-c9f56ce9.tunnl.gg',
      '           Pro: your own name, no time limits and 10 GB a day, from $5/mo: https://tunnl.gg/pricing?utm_source=ssh&utm_campaign=time',
      '  Account  See and replay every request with a free account: https://tunnl.gg/dashboard?utm_source=ssh&utm_campaign=signup'
    ].join('\n'))).toBe('https://silent-valley-c9f56ce9.tunnl.gg');
    for (const provider of PROVIDERS.filter((entry) => entry.spec.command)) expect(provider.spec.command).toContain('{port}');
  });

  it('P2: --share-via takes known services in the order given, once each, and says which names are known when one is not', () => {
    expect(parseVia('cloudflare, tunnlgg,cloudflare')).toEqual({ ids: ['cloudflare', 'tunnlgg'] });
    expect(parseVia('Pinggy')).toEqual({ ids: ['pinggy'] });
    expect(parseVia('ngrok,pinggy')).toEqual({ problem: expect.stringMatching(/cloudflare, tunnlgg, pinggy.*not known: ngrok/) });
    expect(parseVia(' , ')).toEqual({ problem: expect.stringContaining('--share-via takes') });
  });

  it('P3: the services that print the address of the person in it say so before they are used', () => {
    expect(providerById('pinggy')?.caveat).toMatch(/public IP address/);
  });
});
