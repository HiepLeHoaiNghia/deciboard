import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY = 1_000_000;

export const escape = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** Headers for the board's own pages: no other site may frame them (clickjacking of Submit). */
export const NO_FRAMING = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };

/**
 * A browser request that another site caused: its Origin is not one of ours, or the browser says it came from another site (a
 * different port of this host counts too). A page of this host sends no Origin on a GET and its own on a POST, and a person typing the
 * address sends `Sec-Fetch-Site: none`, so neither is foreign; a tool without those headers (curl) is not either.
 */
export const isForeign = (headers: IncomingHttpHeaders, allowed: readonly string[]): boolean => {
  const { origin } = headers;
  if (typeof origin === 'string' && !allowed.includes(origin)) return true;
  const site = headers['sec-fetch-site'];
  return site === 'cross-site' || site === 'same-site';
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
