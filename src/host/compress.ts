// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { OutgoingHttpHeaders } from 'node:http';
import { brotliCompressSync, constants, createBrotliCompress, createGzip, gzipSync, type BrotliCompress, type Gzip } from 'node:zlib';

export type Encoding = 'br' | 'gzip';

const COMPRESSIBLE = /^(text\/(html|css|plain|javascript|xml)|application\/(javascript|x-javascript|json|manifest\+json|xml|xhtml\+xml)|image\/svg\+xml)/i;
/** Below this a body is not worth the CPU or the header bytes. */
const MIN_BYTES = 1024;
/** Brotli at quality 4 is about as fast as gzip and smaller; the default (11) would stall the first paint. */
const BROTLI = { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } };

const accepts = (acceptEncoding: string | undefined, name: string): boolean =>
  (acceptEncoding ?? '').split(',').some((part) => {
    const [token, ...params] = part.trim().toLowerCase().split(';');
    if (token !== name) return false;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    return q === undefined || Number(q.slice(2)) > 0;
  });

/**
 * How to compress an answer the proxy sends to the browser, if at all. The target is asked for identity (the page is rewritten), so on
 * a tunnel every script and style would cross it uncompressed: this puts the compression back on the last hop. Only text types, never
 * a stream (`text/event-stream`), a range, a body already encoded, one under 1 KB, or one the target marked `no-transform`.
 */
export function encodingFor(
  acceptEncoding: string | undefined,
  method: string | undefined,
  status: number,
  headers: OutgoingHttpHeaders
): Encoding | undefined {
  if (method === 'HEAD' || status === 204 || status === 304 || status === 206) return undefined;
  if (headers['content-encoding'] !== undefined) return undefined;
  if (/no-transform/i.test(String(headers['cache-control'] ?? ''))) return undefined;
  if (!COMPRESSIBLE.test(String(headers['content-type'] ?? ''))) return undefined;
  const length = Number(headers['content-length']);
  if (headers['content-length'] !== undefined && Number.isFinite(length) && length < MIN_BYTES) return undefined;
  if (accepts(acceptEncoding, 'br')) return 'br';
  return accepts(acceptEncoding, 'gzip') ? 'gzip' : undefined;
}

/** Marks the headers of a compressed answer: its length and validator no longer describe what is sent. */
export function markEncoded(headers: OutgoingHttpHeaders, encoding: Encoding): void {
  headers['content-encoding'] = encoding;
  delete headers['content-length'];
  delete headers.etag;
  const vary = String(headers.vary ?? '');
  if (!/(^|,)\s*(accept-encoding|\*)\s*(,|$)/i.test(vary)) headers.vary = vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding';
}

export const encoderFor = (encoding: Encoding): BrotliCompress | Gzip => (encoding === 'br' ? createBrotliCompress(BROTLI) : createGzip());

export const compressBody = (body: Buffer, encoding: Encoding): Buffer =>
  encoding === 'br' ? brotliCompressSync(body, BROTLI) : gzipSync(body);
