// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { explainTunnelFailure } from './tunnel-failure';

/** What cloudflared printed on a GitHub Ubuntu runner, as it was (run 48222020825). */
const REAL_429 = [
  ' to investigate your use of Tunnels for violations of such terms. If you intend to use Tunnels in production you should use a pre-created named tunnel by following: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps',
  '2026-12-09T03:22:04Z INF Requesting new quick Tunnel on trycloudflare.com...',
  'quick tunnel provisioning failed with status 429: [10000] Tunnelstore request failed'
].join('\n');
const REAL_X509 = 'failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": tls: failed to verify certificate: x509: certificate signed by unknown authority';

describe('what a person is told when the quick tunnel cannot start', () => {
  it('F1: the 429 that Cloudflare answers is said in plain words, with the two things to do (wait, or another tunnel)', () => {
    const text = explainTunnelFailure(REAL_429) ?? '';
    expect(text).toMatch(/limiting quick tunnels from your network address \(HTTP 429\)/);
    expect(text).toMatch(/Wait a few minutes/);
    expect(text).toContain('--share-cmd');
    expect(text).toMatch(/share <round\.json> --answerable.*receive <reply\.json> <round\.json>/s);
    expect(text).not.toMatch(/Tunnelstore/);
  });

  it('F2: a machine with no root certificates is told to install them', () => {
    const text = explainTunnelFailure(REAL_X509) ?? '';
    expect(text).toMatch(/no root certificates/);
    expect(text).toContain('ca-certificates');
  });

  it('F3: any other output, an unrelated 429 in a port or a time, and nothing at all, are not explained', () => {
    expect(explainTunnelFailure('')).toBeUndefined();
    expect(explainTunnelFailure('failed to dial to edge with quic: timeout')).toBeUndefined();
    expect(explainTunnelFailure('2026-12-09T14:29:42Z INF connection on port 4290 started')).toBeUndefined();
    expect(explainTunnelFailure('request id 14297 done')).toBeUndefined();
  });
});
