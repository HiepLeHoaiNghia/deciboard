import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY = 1_000_000;

export const escape = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** Headers for the board's own pages: no other site may frame them (clickjacking of Submit). */
export const NO_FRAMING = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };

const FRAMING_DESTINATIONS = ['document', 'iframe', 'frame'];
const originOfAddress = (address: string): string => {
  try {
    return new URL(address).origin;
  } catch {
    return '';
  }
};

/**
 * A browser request that another site caused: its Origin is not one of `own`, or the browser says it came from another site. The board
 * and the proxy are two ports of one host (the browser calls that "same-site"): the proxy takes a navigation into a frame whose Referer
 * is a `parents` origin (the board framing the page) and nothing else from another port. A person typing the address sends
 * `Sec-Fetch-Site: none`, a tool without those headers (curl) sends none: neither is foreign.
 */
export const isForeign = (headers: IncomingHttpHeaders, own: readonly string[], parents: readonly string[] = []): boolean => {
  const { origin, referer } = headers;
  if (typeof origin === 'string' && !own.includes(origin)) return true;
  const site = headers['sec-fetch-site'];
  if (site === 'cross-site') return true;
  if (site !== 'same-site') return false;
  const dest = headers['sec-fetch-dest'];
  const framed = typeof dest === 'string' && FRAMING_DESTINATIONS.includes(dest);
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
