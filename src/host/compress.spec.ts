// @vitest-environment node
// living-docs-exempt — spec only.
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { encodingFor, markEncoded } from './compress';
import { proxyRequest } from './proxy';

const js = { 'content-type': 'text/javascript' };

describe('which answers get compressed', () => {
  it('C1: text goes as brotli when the browser takes it, else gzip, else plain', () => {
    expect(encodingFor('gzip, deflate, br', 'GET', 200, js)).toBe('br');
    expect(encodingFor('gzip', 'GET', 200, js)).toBe('gzip');
    expect(encodingFor('br;q=0, gzip;q=0', 'GET', 200, js)).toBeUndefined();
    expect(encodingFor(undefined, 'GET', 200, js)).toBeUndefined();
  });

  it('C2: never a stream, an image, a range, a HEAD, an encoded body, a tiny body or a no-transform one', () => {
    expect(encodingFor('br', 'GET', 200, { 'content-type': 'text/event-stream' })).toBeUndefined();
    expect(encodingFor('br', 'GET', 200, { 'content-type': 'image/png' })).toBeUndefined();
    expect(encodingFor('br', 'GET', 206, js)).toBeUndefined();
    expect(encodingFor('br', 'HEAD', 200, js)).toBeUndefined();
    expect(encodingFor('br', 'GET', 200, { ...js, 'content-encoding': 'gzip' })).toBeUndefined();
    expect(encodingFor('br', 'GET', 200, { ...js, 'content-length': '200' })).toBeUndefined();
    expect(encodingFor('br', 'GET', 200, { ...js, 'cache-control': 'public, no-transform' })).toBeUndefined();
  });

  it('C3: a compressed answer loses its length and validator and varies on Accept-Encoding', () => {
    const headers = { ...js, 'content-length': '5000', etag: '"x"', vary: 'Origin' };
    markEncoded(headers, 'gzip');
    expect(headers).toEqual({ ...js, 'content-encoding': 'gzip', vary: 'Origin, Accept-Encoding' });
  });
});

describe('through the proxy', () => {
  const page = `<!doctype html><html><body>${'<p>hello</p>'.repeat(300)}</body></html>`;
  const script = 'const answer = 42;\n'.repeat(300);
  let upstream: Server;
  let front: Server;
  let seenByTarget = '';
  let base = '';

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      seenByTarget = String(req.headers['accept-encoding']);
      const html = req.url === '/';
      res.writeHead(200, { 'content-type': html ? 'text/html' : 'text/javascript' });
      res.end(html ? page : script);
    });
    await new Promise<void>((done) => upstream.listen(0, '127.0.0.1', done));
    const target = new URL(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`);
    front = createServer((req, res) => proxyRequest(req, res, target, '/__rb/review-board-page.js'));
    await new Promise<void>((done) => front.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(front.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    front.closeAllConnections();
    upstream.closeAllConnections();
    await Promise.all([front, upstream].map((s) => new Promise((done) => s.close(done))));
  });

  const get = (path: string, acceptEncoding: string) =>
    new Promise<{ headers: Record<string, unknown>; body: Buffer }>((resolve, reject) => {
      request(`${base}${path}`, { headers: { 'accept-encoding': acceptEncoding } }, (res) => {
        const parts: Buffer[] = [];
        res.on('data', (part: Buffer) => parts.push(part));
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(parts) }));
      })
        .on('error', reject)
        .end();
    });

  it('C4: a script is sent brotli-compressed to the browser and identity to the target', async () => {
    const answer = await get('/app.js', 'br, gzip');
    expect(seenByTarget).toBe('identity');
    expect(answer.headers['content-encoding']).toBe('br');
    expect(answer.body.length).toBeLessThan(script.length / 4);
    expect(brotliDecompressSync(answer.body).toString()).toBe(script);
  });

  it('C5: the HTML keeps its injected script tag through compression, with a true length', async () => {
    const answer = await get('/', 'gzip');
    expect(answer.headers['content-encoding']).toBe('gzip');
    expect(Number(answer.headers['content-length'])).toBe(answer.body.length);
    expect(gunzipSync(answer.body).toString()).toContain('<script src="/__rb/review-board-page.js"></script>');
  });

  it('C6: a browser that takes no encoding gets the plain text', async () => {
    const answer = await get('/app.js', 'identity');
    expect(answer.headers['content-encoding']).toBeUndefined();
    expect(answer.body.toString()).toBe(script);
  });
});
