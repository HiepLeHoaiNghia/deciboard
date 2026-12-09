// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.

/**
 * What to tell a person when cloudflared's quick tunnel ended before it printed an address, for the two causes that have a remedy;
 * `undefined` for anything else (the caller then shows what cloudflared printed). Only for the default tunnel: a command the person
 * wrote prints its own errors.
 *
 * - Cloudflare answers HTTP 429 when one network address asks for too many quick tunnels in a row. The addresses of shared machines
 *   (an office, a VPN, a CI runner) hit it more than a home connection; it can last many minutes.
 * - "certificate signed by unknown authority" is a machine with no root certificates (a minimal Linux image).
 */
export function explainTunnelFailure(printed: string): string | undefined {
  if (/status 429|\b429\b.*(?:Tunnelstore|quick tunnel)|(?:Tunnelstore|quick tunnel).*\b429\b/i.test(printed)) {
    return [
      'Cloudflare is limiting quick tunnels from your network address (HTTP 429): too many were asked for in a row from it, and a shared network (an office, a VPN, a CI runner) reaches that limit sooner than a home connection.',
      'Wait a few minutes and run the command again, or use another tunnel now: --share-cmd "<your tunnel command with {port}>" (ssh, bore, frp, ngrok, your own relay).',
      'If no item of the round shows a live page (--target), you can send one file that the other person answers, with no tunnel: deciboard share <round.json> --answerable, then deciboard receive <reply.json> <round.json> when it comes back.'
    ].join('\n');
  }
  if (/certificate signed by unknown authority|failed to verify certificate/i.test(printed)) {
    return [
      'cloudflared could not check the certificate of Cloudflare: this machine has no root certificates installed.',
      'Install them (on Debian or Ubuntu: apt-get install ca-certificates) and run the command again.'
    ].join('\n');
  }
  return undefined;
}
