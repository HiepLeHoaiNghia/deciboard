// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
/** Validated public origins for sharing a local Deciboard host behind a tunnel or reverse proxy. */
export type PublicOrigins = {
  publicOrigin?: string;
  publicFrameOrigin?: string;
};

type Names = {
  publicUrl: string;
  publicFrameUrl: string;
  target: string;
  noInject: string;
};

const CLI_NAMES: Names = {
  publicUrl: '--public-url',
  publicFrameUrl: '--public-frame-url',
  target: '--target',
  noInject: '--no-inject'
};

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const IPV6_HOST = /^\[[0-9a-f:]+\]$/i;
const IPV4_HOST = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const DNS_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

const validHostname = (hostname: string): boolean =>
  IPV6_HOST.test(hostname) || IPV4_HOST.test(hostname) || (hostname.length <= 253 && DNS_HOST.test(hostname));

/** Validates and normalizes one public origin (scheme + host + optional non-default port; no path, query, hash or credentials). */
export function parsePublicOrigin(raw: string, flagName: string): { origin: string } | { problem: string } {
  if (CONTROL_CHARS.test(raw)) {
    return { problem: `${flagName} must not contain control characters.` };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { problem: `${flagName} needs an http or https origin, for example https://board.example.com.` };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { problem: `${flagName} "${trimmed}" is not a valid URL. Write an origin such as https://board.example.com.` };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { problem: `${flagName} must be an http or https URL, not ${url.protocol}.` };
  }
  if (url.username !== '' || url.password !== '' || /^https?:\/\/[^/?#]*@/i.test(trimmed)) {
    return { problem: `${flagName} must not include credentials.` };
  }
  if (!validHostname(url.hostname)) {
    return { problem: `${flagName} has an invalid hostname "${url.hostname}".` };
  }
  if (url.search !== '' || trimmed.includes('?')) {
    return { problem: `${flagName} must be an origin only, with no query string.` };
  }
  if (url.hash !== '' || trimmed.includes('#')) {
    return { problem: `${flagName} must be an origin only, with no hash fragment.` };
  }
  if (url.pathname !== '/') {
    return { problem: `${flagName} must be an origin only, with no custom path ("${url.pathname}").` };
  }
  if (url.origin === 'null') {
    return { problem: `${flagName} "${trimmed}" has no valid origin.` };
  }
  return { origin: url.origin };
}

/** Validates `--public-url` and `--public-frame-url` together with the target and inject mode. */
export function resolvePublicOrigins(
  input: { publicUrl?: string; publicFrameUrl?: string },
  context: { target: boolean; inject: boolean },
  names: Partial<Names> = {}
): { origins: PublicOrigins } | { problem: string } {
  const n: Names = { ...CLI_NAMES, ...names };
  let publicOrigin: string | undefined;
  if (input.publicUrl !== undefined) {
    const checked = parsePublicOrigin(input.publicUrl, n.publicUrl);
    if ('problem' in checked) return checked;
    publicOrigin = checked.origin;
  }
  let publicFrameOrigin: string | undefined;
  if (input.publicFrameUrl !== undefined) {
    if (!publicOrigin) {
      return { problem: `${n.publicFrameUrl} requires ${n.publicUrl}.` };
    }
    if (!context.target) {
      return { problem: `${n.publicFrameUrl} goes to the proxied page under review: add ${n.target} too.` };
    }
    if (!context.inject) {
      return { problem: `${n.publicFrameUrl} needs the proxy, which ${n.noInject} turns off: drop ${n.noInject}.` };
    }
    const checked = parsePublicOrigin(input.publicFrameUrl, n.publicFrameUrl);
    if ('problem' in checked) return checked;
    if (checked.origin === publicOrigin) {
      return {
        problem: `${n.publicFrameUrl} must differ from ${n.publicUrl}; drop ${n.publicFrameUrl} to use single-origin mode.`
      };
    }
    publicFrameOrigin = checked.origin;
  }
  return {
    origins: {
      ...(publicOrigin ? { publicOrigin } : {}),
      ...(publicFrameOrigin ? { publicFrameOrigin } : {})
    }
  };
}

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;
/** Whether an address points at the machine that runs the board, which is no address at all for anyone who opens a shared link. */
export const isLoopbackHost = (hostname: string): boolean => LOOPBACK.test(hostname) || hostname.endsWith('.localhost');

/**
 * Warnings for a tunnel set-up that opens but shows the person who gets the link a blank frame, or sends their answers in the clear.
 * It only reads the flags: it cannot know what a tunnel points at, so it names what each flag needs.
 */
export function tunnelWarnings(
  origins: PublicOrigins,
  context: { target?: URL; inject: boolean },
  names: Partial<Names> = {}
): string[] {
  const n: Names = { ...CLI_NAMES, ...names };
  const { publicOrigin, publicFrameOrigin } = origins;
  if (!publicOrigin) return [];
  const warnings: string[] = [];
  for (const [flag, origin] of [[n.publicUrl, publicOrigin], [n.publicFrameUrl, publicFrameOrigin]] as const) {
    if (!origin) continue;
    const url = new URL(origin);
    if (isLoopbackHost(url.hostname)) {
      warnings.push(`${flag} ${origin} is this machine: nobody else can open it. Use the https address your tunnel printed (for example https://name.trycloudflare.com).`);
    }
    if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
      warnings.push(`${flag} ${origin} is plain http: the answers and any session cookie cross the internet in the clear. Put the tunnel behind https.`);
    }
  }
  const { target, inject } = context;
  if (target && !inject && isLoopbackHost(target.hostname)) {
    warnings.push(`${n.noInject} makes the board frame ${target.origin} straight from the browser of whoever opens the link, and for them that address is their own machine: the frame stays blank. Drop ${n.noInject} so the board serves the page itself.`);
  }
  if (publicFrameOrigin) {
    warnings.push(`${n.publicFrameUrl} ${publicFrameOrigin} must reach the "Proxy:" port printed below, not the board port, or the frame stays blank. One tunnel on the board port with only ${n.publicUrl} is simpler.`);
  }
  return warnings;
}
