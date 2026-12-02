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
