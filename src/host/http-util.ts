import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY = 1_000_000;

export const escape = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** Headers for the board's own pages: no other site may frame them (clickjacking of Submit). */
export const NO_FRAMING = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };

const SAME_SITE_FRAMING = ['document', 'iframe', 'frame'];
const CROSS_SITE_FRAMING = ['iframe', 'frame'];
const originOfAddress = (address: string): string => {
  try {
    return new URL(address).origin;
  } catch {
    return '';
  }
};

/**
 * Safely extracts the pathname of an incoming HTTP request target without throwing on malformed URLs
 * or treating protocol-relative (`//...`) / backslash-prefixed (`/\...`) targets as another host.
 * Returns `null` for non-origin-form or unparseable targets.
 */
export function pathnameOf(rawUrl: string | undefined): string | null {
  const raw = rawUrl || '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
  try {
    const parsed = new URL(raw, 'http://host');
    return parsed.origin === 'http://host' ? parsed.pathname : null;
  } catch {
    return null;
  }
}

/**
 * Whether an incoming HTTP `Host` header matches one of `allowedOrigins`. Tunnels and reverse proxies often terminate TLS
 * and forward `Host: <public-host>` over plain HTTP to `127.0.0.1`, so hostnames/ports are compared directly rather than
 * assuming `http://` matches the origin scheme.
 */
export function hostAllowed(host: string | undefined, allowedOrigins: readonly string[]): boolean {
  if (!host) return false;
  const raw = host.trim().toLowerCase();
  if (!raw || /[\s/@\\]/.test(raw)) return false;
  return allowedOrigins.some((origin) => {
    const url = new URL(origin);
    if (raw === url.host) return true;
    const defaultPort = url.protocol === 'https:' ? '443' : '80';
    return url.port === '' && raw === `${url.hostname}:${defaultPort}`;
  });
}

/**
 * A browser request that another site caused: its Origin is not one of `own`, or the browser says it came from another site.
 * The board and the proxy may be two ports of one host (`same-site`) or two public tunnel domains (`cross-site` under the
 * Public Suffix List): the proxy takes a framing navigation whose Referer is a `parents` origin (`iframe`/`frame` for
 * `cross-site`, plus `document` for local `same-site`) and refuses every other `same-site` or `cross-site` request.
 * A person typing the address sends `Sec-Fetch-Site: none`, a tool without those headers (curl) sends none: neither is foreign.
 */
export const isForeign = (headers: IncomingHttpHeaders, own: readonly string[], parents: readonly string[] = []): boolean => {
  const { origin, referer } = headers;
  if (typeof origin === 'string' && !own.includes(origin)) return true;
  const site = headers['sec-fetch-site'];
  if (site !== 'same-site' && site !== 'cross-site') return false;
  const dest = headers['sec-fetch-dest'];
  const destinations = site === 'cross-site' ? CROSS_SITE_FRAMING : SAME_SITE_FRAMING;
  const framed = typeof dest === 'string' && destinations.includes(dest);
  return !(framed && typeof referer === 'string' && parents.includes(originOfAddress(referer)));
};

export const reply = (
  res: ServerResponse,
  status: number,
  type: string,
  body: string | Buffer,
  extra: Record<string, string> = {}
) => {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
  res.end(body);
};
export const json = (res: ServerResponse, status: number, value: unknown) =>
  reply(res, status, 'application/json', JSON.stringify(value));

export function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (part: Buffer) => {
      size += part.length;
      if (size > MAX_BODY) {
        reject(new Error('too large'));
        req.destroy();
      } else {
        parts.push(part);
      }
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}
