// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Host, RoundRefused, startHost } from './server';

const fixtures = join(import.meta.dirname, 'fixtures');
const TAG = '<script src="/__rb/review-board-page.js"></script>';

type Reply = { status: number; headers: IncomingHttpHeaders; text: string };
const call = (
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const req = request(url, { method: options.method ?? 'GET', headers: options.headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(parts).toString('utf8') })
      );
    });
    req.on('error', reject);
    req.end(options.body);
  });

let target: Server;
let targetUrl: string;
const seen: { host?: string; origin?: string; body?: string; accept?: string }[] = [];
const upgradesClosed: string[] = [];

const work = mkdtempSync(join(tmpdir(), 'rb-host-'));
const boardDir = join(work, 'board');
const pageScript = join(work, 'page.js');
const roundPath = join(work, 'round.json');

beforeAll(async () => {
  target = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      seen.push({
        host: req.headers.host,
        origin: req.headers.origin,
        body: Buffer.concat(chunks).toString('utf8'),
        accept: req.headers['accept-encoding'] as string | undefined
      });
      const path = (req.url ?? '/').split('?')[0];
      const html = (body: string, extra: Record<string, string> = {}) => {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...extra });
        res.end(body);
      };
      if (path === '/page.html') {
        html('<html><body><h1>Target</h1></body></html>', {
          'x-frame-options': 'DENY',
          'content-security-policy': "default-src 'self'; frame-ancestors 'none'"
        });
      } else if (path === '/rel/a.html') {
        html('<html><body><link href="b.css"><img src="/root.png"></body></html>');
      } else if (path === '/rel/b.css') {
        res.writeHead(200, { 'content-type': 'text/css', 'x-frame-options': 'DENY' });
        res.end('body{color:black}');
      } else if (path === '/data.json') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      } else if (path === '/nobody') {
        html('<p>plain</p>');
      } else if (path === '/gz') {
        res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
        res.end(gzipSync('<html><body>zipped</body></html>'));
      } else if (path === '/redirect') {
        res.writeHead(302, { location: `${targetUrl}/page.html?x=1` });
        res.end();
      } else if (path === '/redirect-out') {
        res.writeHead(302, { location: 'https://example.org/away' });
        res.end();
      } else if (path === '/echo') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end(`${req.method} ${req.url} ${Buffer.concat(chunks).toString('utf8')}`);
      } else {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('nothing here');
      }
    });
  });
  target.on('upgrade', (req, socket) => {
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
    socket.on('data', (data) => socket.write(Buffer.concat([Buffer.from(`${req.url}:`), data])));
    socket.on('end', () => socket.end()); // an http server keeps the socket half-open until it answers the FIN
    socket.on('close', () => upgradesClosed.push(req.url ?? ''));
  });
  await new Promise<void>((done) => {
    target.listen(0, '127.0.0.1', done);
  });
  targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}`;
  writeFileSync(join(work, 'page.js'), '/* page script */');
  const { mkdirSync } = await import('node:fs');
  mkdirSync(boardDir);
  writeFileSync(join(boardDir, 'board.js'), 'window.boardLoaded = true;');
  writeFileSync(join(boardDir, 'board.css'), '.rb-root{}');
  writeFileSync(roundPath, readFileSync(join(fixtures, 'round.json')));
});

afterAll(async () => {
  // The proxy reuses its connections to the target: drop them, or close() waits for them
  target.closeAllConnections();
  await new Promise((done) => {
    target.close(done);
  });
});

const open = (extra: Partial<Parameters<typeof startHost>[0]> = {}) =>
  startHost({ roundPath, target: `${targetUrl}/page.html`, port: 0, assets: { boardDir, pageScript }, ...extra });

describe('start', () => {
  it('binds to 127.0.0.1 only and prints a board address under /__rb/', async () => {
    const host = await open();
    try {
      expect(host.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/__rb\/$/);
      expect(host.answersPath).toBe(join(work, 'round.answers.json'));
    } finally {
      await host.close();
    }
  });

  it('refuses a round that does not validate, with the fixable messages', async () => {
    const bad = join(work, 'bad.json');
    writeFileSync(bad, JSON.stringify({ id: 'x', title: 'x', groups: [], items: [] }));
    const refused = await open({ roundPath: bad }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(RoundRefused);
    const lines = (refused as RoundRefused).lines.join('\n');
    expect(lines).toContain('$.how');
    expect(lines).toContain('fix:');
  });

  it('refuses a missing file and text that is not JSON, naming the file', async () => {
    const missing = await open({ roundPath: join(work, 'nope.json') }).catch((error: unknown) => error);
    expect(missing).toBeInstanceOf(RoundRefused);
    expect((missing as RoundRefused).lines.join(' ')).toContain('nope.json');
    const text = join(work, 'text.json');
    writeFileSync(text, '{oops');
    const broken = await open({ roundPath: text }).catch((error: unknown) => error);
    expect((broken as RoundRefused).lines.join(' ')).toContain('not valid JSON');
  });

  it('refuses a target that is not an http or https address', async () => {
    const refused = await open({ target: 'file:///etc/passwd' }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(Error);
    expect((refused as Error).message).toContain('http or https');
  });
});

describe('the board page', () => {
  let host: Host;
  beforeAll(async () => {
    host = await open();
  });
  afterAll(() => host.close());
  const at = (path: string) => `${host.url.replace('/__rb/', '')}${path}`;

  it('serves the board html, its script and its styles', async () => {
    const page = await call(at('/__rb/'));
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.text).toContain('/__rb/board.js');
    expect(page.text).toContain('/__rb/board.css');
    expect((await call(at('/__rb/board.js'))).text).toContain('boardLoaded');
    expect((await call(at('/__rb/board.css'))).headers['content-type']).toContain('text/css');
  });

  it('sends headers that stop another site framing the board', async () => {
    const board = await call(at('/__rb/'));
    expect(board.headers['x-frame-options']).toBe('DENY');
    expect(board.headers['content-security-policy']).toBe("frame-ancestors 'none'");
  });

  it('answers /__rb with a redirect to /__rb/ and an unknown /__rb path with 404', async () => {
    expect((await call(at('/__rb'))).headers.location).toBe('/__rb/');
    expect((await call(at('/__rb/nothing'))).status).toBe(404);
  });

  it('tells the board the round, the frame address, the mode and the answers file', async () => {
    const config = JSON.parse((await call(at('/__rb/config'))).text);
    expect(config).toMatchObject({
      mode: 'inject',
      frame: `${host.proxyUrl}/page.html`,
      answersFile: 'round.answers.json',
      pageScript: true
    });
    expect(JSON.parse((await call(at('/__rb/round'))).text).id).toBe('fx1');
  });

  it('refuses a request whose Host is not the loopback address of the host, and a foreign Origin on a write', async () => {
    const foreign = await call(at('/__rb/config'), { headers: { host: 'evil.example' } });
    expect(foreign.status).toBe(403);
    const origin = await call(at('/__rb/answers'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://evil.example' },
      body: '{"answers":{}}'
    });
    expect(origin.status).toBe(403);
  });

  it('serves the page under review from another origin than the board, and answers a path of it on the board with a pointer, not the page', async () => {
    const board = new URL(host.url);
    const proxy = new URL(host.proxyUrl ?? '');
    expect(proxy.hostname).toBe('127.0.0.1');
    expect(proxy.port).not.toBe(board.port);
    const onBoard = await call(at('/page.html'));
    expect(onBoard.status).toBe(404);
    expect(onBoard.text).toContain('own address');
  });

  it('does not let the page under review answer, read the config, or call the board: its origin is not the board\'s', async () => {
    const fromPage = { origin: host.proxyUrl ?? '' };
    const answer = await call(at('/__rb/answers'), { method: 'POST', headers: { 'content-type': 'application/json', ...fromPage }, body: '{"answers":{}}' });
    const probe = await call(at('/__rb/probe'), { method: 'POST', headers: { 'content-type': 'text/plain', ...fromPage }, body: '{}' });
    expect([answer.status, probe.status]).toEqual([403, 403]);
    expect((await call(at('/__rb/config'))).headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('the proxy in inject mode', () => {
  let host: Host;
  beforeAll(async () => {
    host = await open();
  });
  afterAll(() => host.close());
  const at = (path: string) => `${host.proxyUrl}${path}`;

  it('injects the page script before </body> and drops the framing headers, keeping the rest of the CSP', async () => {
    const page = await call(at('/page.html'));
    expect(page.status).toBe(200);
    expect(page.text).toBe(`<html><body><h1>Target</h1>${TAG}</body></html>`);
    expect(page.headers['x-frame-options']).toBeUndefined();
    expect(page.headers['content-security-policy']).toBe(`default-src 'self'; frame-ancestors ${new URL(host.url).origin} http://localhost:${new URL(host.url).port}`);
    expect(Number(page.headers['content-length'])).toBe(Buffer.byteLength(page.text));
  });

  it('serves the page script from the host, at the path the tag names', async () => {
    const script = await call(at('/__rb/review-board-page.js'));
    expect(script.status).toBe(200);
    expect(script.text).toBe('/* page script */');
  });

  it('takes a navigation into a frame from the board and nothing else from the board port', async () => {
    const board = new URL(host.url).origin;
    const frame = { 'sec-fetch-site': 'same-site', 'sec-fetch-dest': 'iframe', referer: `${board}/` };
    expect((await call(at('/data.json'), { headers: frame })).status).toBe(200);
    const fetched = await call(at('/data.json'), { headers: { ...frame, 'sec-fetch-dest': 'empty' } });
    const elsewhere = await call(at('/data.json'), { headers: { ...frame, referer: 'http://127.0.0.1:3000/' } });
    const noReferer = await call(at('/data.json'), { headers: { 'sec-fetch-site': 'same-site', 'sec-fetch-dest': 'iframe' } });
    expect([fetched.status, elsewhere.status, noReferer.status]).toEqual([403, 403, 403]);
  });

  it('keeps relative and root-relative URLs of the target working', async () => {
    const page = await call(at('/rel/a.html'));
    expect(page.text).toContain('href="b.css"');
    const css = await call(at('/rel/b.css'));
    expect(css.text).toBe('body{color:black}');
    expect(css.headers['x-frame-options']).toBeUndefined();
    expect((await call(at('/root.png'))).status).toBe(404);
  });

  it('leaves a response that is not html untouched', async () => {
    const data = await call(at('/data.json'));
    expect(data.text).toBe('{"ok":true}');
  });

  it('appends the script to a page with no closing body tag', async () => {
    expect((await call(at('/nobody'))).text).toBe(`<p>plain</p>${TAG}`);
  });

  it('decodes a compressed page to inject, and serves it plain', async () => {
    const page = await call(at('/gz'));
    expect(page.text).toBe(`<html><body>zipped${TAG}</body></html>`);
    expect(page.headers['content-encoding']).toBeUndefined();
  });

  it('rewrites a redirect to the target into a path of the host and leaves another site alone', async () => {
    expect((await call(at('/redirect'))).headers.location).toBe('/page.html?x=1');
    expect((await call(at('/redirect-out'))).headers.location).toBe('https://example.org/away');
  });

  it('forwards the method, the path with its query and the body, and sends the target its own Host', async () => {
    seen.length = 0;
    const echo = await call(at('/echo?a=1'), { method: 'POST', body: 'hello', headers: { origin: host.proxyUrl ?? '' } });
    expect(echo.text).toBe('POST /echo?a=1 hello');
    expect(seen[0].host).toBe(targetUrl.replace('http://', ''));
    expect(seen[0].origin).toBe(targetUrl);
    expect(seen[0].accept).toBe('identity');
  });

  it('refuses a request another site caused, and the target never sees it', async () => {
    seen.length = 0;
    const post = await call(at('/echo'), { method: 'POST', body: 'x', headers: { origin: 'http://evil.example' } });
    const crossSite = await call(at('/data.json'), { headers: { 'sec-fetch-site': 'cross-site' } });
    const otherPort = await call(at('/data.json'), { headers: { 'sec-fetch-site': 'same-site' } });
    expect([post.status, crossSite.status, otherPort.status]).toEqual([403, 403, 403]);
    expect(seen).toEqual([]);
    const own = await call(at('/data.json'), { headers: { 'sec-fetch-site': 'same-origin' } });
    const typed = await call(at('/data.json'), { headers: { 'sec-fetch-site': 'none' } });
    expect([own.status, typed.status]).toEqual([200, 200]);
  });

  it('says what happened when the target is down, in the frame', async () => {
    const lost = await startHost({
      roundPath,
      target: 'http://127.0.0.1:1/x',
      port: 0,
      assets: { boardDir, pageScript }
    });
    try {
      const reply = await call(`${lost.proxyUrl}/x`);
      expect(reply.status).toBe(502);
      expect(reply.text).toContain('127.0.0.1:1');
    } finally {
      await lost.close();
    }
  });

  it('passes a WebSocket upgrade through to the target', async () => {
    const echoed = await new Promise<string>((resolve, reject) => {
      const req = request(at('/ws'), { headers: { connection: 'Upgrade', upgrade: 'websocket' } });
      req.on('upgrade', (_res, socket) => {
        socket.on('data', (data) => {
          resolve(data.toString());
          socket.destroy();
        });
        socket.write('ping');
      });
      req.on('error', reject);
      req.end();
    });
    expect(echoed).toBe('/ws:ping');
    // the proxy ends its side to the target when the browser's socket goes
    for (let waited = 0; waited < 40 && upgradesClosed.length === 0; waited += 1) {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    }
    expect(upgradesClosed).toEqual(['/ws']);
  });

  it('does not pass a WebSocket upgrade that another site started', async () => {
    const outcome = await new Promise<string>((resolve) => {
      const req = request(at('/ws'), { headers: { connection: 'Upgrade', upgrade: 'websocket', origin: 'http://evil.example' } });
      req.on('upgrade', () => resolve('upgraded'));
      req.on('error', () => resolve('refused'));
      req.end();
    });
    expect(outcome).toBe('refused');
  });
});

describe('the page script is not built yet', () => {
  it('serves a stub that says so, and tells the caller in notes', async () => {
    const host = await open({ assets: { boardDir, pageScript: null } });
    try {
      const script = await call(`${host.proxyUrl}/__rb/review-board-page.js`);
      expect(script.status).toBe(200);
      expect(script.text).toContain('not built');
      expect(host.notes.join(' ')).toContain('page script');
    } finally {
      await host.close();
    }
  });
});

describe('the mode --no-inject', () => {
  it('frames the target URL itself and proxies nothing', async () => {
    const host = await open({ inject: false });
    try {
      const base = host.url.replace('/__rb/', '');
      const config = JSON.parse((await call(`${base}/__rb/config`)).text);
      expect(config).toMatchObject({ mode: 'frame', frame: `${targetUrl}/page.html` });
      const other = await call(`${base}/page.html`);
      expect(other.status).toBe(404);
      expect(other.text).toContain('--no-inject');
    } finally {
      await host.close();
    }
  });
});

describe('the answers file', () => {
  let host: Host;
  const file = join(work, 'round.answers.json');
  beforeAll(async () => {
    host = await open();
  });
  afterAll(() => host.close());
  const at = (path: string) => `${host.url.replace('/__rb/', '')}${path}`;
  const post = (answers: object, submit = false) =>
    call(at('/__rb/answers'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answers, ...(submit ? { submit: true } : {}) })
    });
  const T = '2026-10-18T10:00:00.000Z';
  const entry = (answer: string, note = '') => ({ answer, note, timestamp: T });

  it('is an empty in-progress document before anything is answered, and writes nothing', async () => {
    expect(existsSync(file)).toBe(false);
    const reply = JSON.parse((await call(at('/__rb/answers'))).text);
    expect(reply).toMatchObject({ round: 'fx1', status: 'in-progress', answers: [] });
    expect(reply.unanswered).toHaveLength(4);
  });

  it('writes <round>.answers.json at every change, with updatedAt and unanswered, and no temp file left', async () => {
    const reply = await post({ 'A-1': entry('newest') });
    expect(reply.status).toBe(200);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved).toMatchObject({ round: 'fx1', status: 'in-progress' });
    expect(saved.answers[0]).toMatchObject({ item: 'A-1', answer: 'newest', label: 'Newest first' });
    expect(saved.unanswered).toEqual(['A-2', 'A-3', 'B-1']);
    expect(Number.isNaN(Date.parse(saved.updatedAt))).toBe(false);
    expect(readdirSync(work).filter((name) => name.includes('.tmp'))).toEqual([]);
  });

  it('reads the file back, so a reload keeps the answers', async () => {
    const reply = JSON.parse((await call(at('/__rb/answers'))).text);
    expect(reply.answers.map((a: { item: string }) => a.item)).toEqual(['A-1']);
  });

  it('writes status "answered" only after Submit: every item answered is a draft, Submit answers it, a changed answer takes it back (#53)', async () => {
    const all = { 'A-1': entry('newest'), 'A-2': entry('pause'), 'A-3': entry('hide'), 'B-1': entry('approve') };
    await post(all);
    let saved = JSON.parse(readFileSync(file, 'utf8'));
    expect([saved.status, saved.submitted, saved.unanswered]).toEqual(['in-progress', false, []]);
    await post(all, true);
    saved = JSON.parse(readFileSync(file, 'utf8'));
    expect([saved.status, saved.submitted]).toEqual(['answered', true]);
    // a save that changes nothing keeps the Submit; one that changes an answer takes it back
    await post(all);
    expect(JSON.parse(readFileSync(file, 'utf8')).status).toBe('answered');
    await post({ ...all, 'A-2': entry('show') });
    expect(JSON.parse(readFileSync(file, 'utf8')).status).toBe('in-progress');
  });

  it('does not submit a round that is not complete, even when the save says submit', async () => {
    await post({ 'A-1': entry('newest') }, true);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect([saved.status, saved.submitted]).toEqual(['in-progress', false]);
  });

  it('keeps a conflicting set in progress and says why', async () => {
    await post({ 'A-1': entry('newest'), 'A-2': entry('pause'), 'A-3': entry('show'), 'B-1': entry('reject') });
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved.status).toBe('in-progress');
    expect(saved.problems.join(' ')).toContain('B-1 = reject and A-3 = show');
  });

  it('refuses a body that is not answers, and writes nothing from it', async () => {
    const before = readFileSync(file, 'utf8');
    const bad = await call(at('/__rb/answers'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{nope'
    });
    expect(bad.status).toBe(400);
    const wrong = await post({ 'A-1': { answer: 5 } });
    expect(wrong.status).toBe(400);
    const notJson = await call(at('/__rb/answers'), {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: '{"answers":{}}'
    });
    expect(notJson.status).toBe(415);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('ignores answers to items or options the round does not have', async () => {
    await post({ 'ZZ-9': entry('x'), 'A-1': entry('sideways') });
    expect(JSON.parse(readFileSync(file, 'utf8')).answers).toEqual([]);
  });
});
