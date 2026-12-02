// @vitest-environment node
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseArgs, USAGE } from './args';
import { run } from './run';

const SECRET = 'tok-9f3a-secret';
const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');

const getHeaders = (url: string): Promise<{ status: number; setCookie: string[] | undefined }> =>
  new Promise((resolve, reject) => {
    const req = request(url, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode ?? 0, setCookie: res.headers['set-cookie'] }));
    });
    req.on('error', reject);
    req.end();
  });

describe('--inject-cookie CLI parsing and validation', () => {
  it('IC1: open and ask accept repeatable --inject-cookie, inline = syntax, and semicolon-separated pairs with optional trailing semicolon', () => {
    const asked = parseArgs([
      'ask',
      'r.json',
      '--target',
      'http://localhost:3000',
      '--inject-cookie',
      'a=1',
      '--inject-cookie=b=2; c=3;'
    ]);
    expect(asked).toMatchObject({ kind: 'ask', injectCookies: ['a=1', 'b=2', 'c=3'] });

    const opened = parseArgs([
      'open',
      'r.json',
      '--target',
      'http://localhost:3000',
      '--inject-cookie',
      'session=dev1; theme=dark'
    ]);
    expect(opened).toMatchObject({ kind: 'open', injectCookies: ['session=dev1', 'theme=dark'] });
  });

  it('IC2: preserves "=" and "==" padding inside JWT/base64 values (splits on first "=" only)', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ==';
    const parsed = parseArgs([
      'ask',
      'r.json',
      '--target',
      'http://localhost:3000',
      `--inject-cookie=jwt_access_token=${jwt}`
    ]);
    expect(parsed).toMatchObject({ kind: 'ask', injectCookies: [`jwt_access_token=${jwt}`] });
  });

  it('IC3: later cookie of the same name wins while preserving first-seen order', () => {
    const acrossFlags = parseArgs([
      'ask',
      'r.json',
      '--target',
      'http://localhost:3000',
      '--inject-cookie',
      'a=1; b=2',
      '--inject-cookie',
      'a=3'
    ]);
    expect(acrossFlags).toMatchObject({ kind: 'ask', injectCookies: ['a=3', 'b=2'] });

    const withinOne = parseArgs([
      'open',
      'r.json',
      '--target',
      'http://localhost:3000',
      '--inject-cookie',
      'a=1; a=2'
    ]);
    expect(withinOne).toMatchObject({ kind: 'open', injectCookies: ['a=2'] });
  });

  it('IC4: stays separate from targetHeaders (--cookie/--header) and is omitted when not passed', () => {
    const both = parseArgs([
      'ask',
      'r.json',
      '--target',
      'http://localhost:3000',
      '--cookie',
      'ssr=1',
      '--header',
      'Authorization: Bearer x',
      '--inject-cookie',
      'spa=2'
    ]);
    expect(both).toMatchObject({
      kind: 'ask',
      targetHeaders: { cookie: 'ssr=1', authorization: 'Bearer x' },
      injectCookies: ['spa=2']
    });
    expect(parseArgs(['ask', 'r.json', '--target', 'http://localhost:3000'])).not.toHaveProperty('injectCookies');
    expect(parseArgs(['open', 'r.json', '--target', 'http://localhost:3000'])).not.toHaveProperty('injectCookies');
  });

  it('IC5: refuses --inject-cookie without --target or with --no-inject on both ask and open', () => {
    for (const cmd of ['ask', 'open']) {
      const noTarget = parseArgs([cmd, 'r.json', '--inject-cookie', 'jwt=tok']);
      expect(noTarget.kind).toBe('error');
      expect(noTarget.kind === 'error' && noTarget.message).toContain(
        '--inject-cookie goes to the page under review: add --target <url>.'
      );

      const noInject = parseArgs([cmd, 'r.json', '--target', 'http://localhost:3000', '--no-inject', '--inject-cookie', 'jwt=tok']);
      expect(noInject.kind).toBe('error');
      expect(noInject.kind === 'error' && noInject.message).toContain(
        '--inject-cookie needs the proxy, which --no-inject turns off: drop --no-inject.'
      );
    }
  });

  it('IC6: rejects malformed entries, non-ASCII/C1 control chars, and reserved Set-Cookie attributes without ever printing any secret or raw input', () => {
    const badInputs = [
      '',
      '   ',
      ';',
      SECRET,
      `a=1; ${SECRET}`,
      `=${SECRET}`,
      `bad name=${SECRET}`,
      `a/b=${SECRET}`,
      `eyJ.${SECRET}=`,
      `${SECRET}/a==`,
      `Bearer ${SECRET}==`,
      'jwt=',
      'jwt=   ',
      `jwt=${SECRET}\r\nSet-Cookie: evil=1`,
      `jwt=${SECRET}\nfoo=bar`,
      `jwt=${SECRET}\0foo`,
      `jwt=${SECRET}\x85next`,
      `jwt=${SECRET}\u2028line-sep`,
      `jwt=${SECRET}\u010d\u010a`,
      `jwt=\u201c${SECRET}\u201d`,
      `Path=/${SECRET}`,
      `Domain=${SECRET}.example.com`,
      `Max-Age=3600`,
      `Expires=Wed, 21 Oct 2026 07:28:00 GMT`,
      `SameSite=None`,
      `Priority=High`,
      `Partitioned=true`,
      `jwt=ok; Path=/admin`
    ];
    for (const raw of badInputs) {
      const parsed = parseArgs(['ask', 'r.json', '--target', 'http://localhost:3000', '--inject-cookie', raw]);
      expect(parsed.kind, JSON.stringify(raw)).toBe('error');
      if (parsed.kind === 'error') {
        expect(parsed.message, JSON.stringify(raw)).not.toContain('Unknown option');
        expect(parsed.message, JSON.stringify(raw)).not.toContain(SECRET);
        expect(parsed.message, JSON.stringify(raw)).toContain('--inject-cookie');
      }
    }
  });

  it('IC7: usage text documents --inject-cookie', () => {
    expect(USAGE).toContain('--inject-cookie');
  });
});

describe('--inject-cookie end-to-end CLI wiring (open & ask)', () => {
  let work: string;
  let roundPath: string;
  let target: Server;
  let targetUrl: string;
  const received: IncomingHttpHeaders[] = [];

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'deci-cli-ic-'));
    roundPath = join(work, 'r.round.json');
    copyFileSync(apiRound, roundPath);
    target = createServer((req, res) => {
      received.push(req.headers);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1>App</h1></body></html>');
    });
    await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
    targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}/app`;
  });

  afterAll(async () => {
    target.closeAllConnections();
    await new Promise((done) => target.close(done));
    rmSync(work, { recursive: true, force: true });
  });

  it('IC8: `deciboard open` wires --inject-cookie to the proxy', async () => {
    received.length = 0;
    const out: string[] = [];
    const err: string[] = [];
    const res = await run(
      ['open', roundPath, '--target', targetUrl, '--port', '0', '--inject-cookie', 'spa_jwt=eyJ.open=='],
      {
        out: (text) => void out.push(text),
        err: (text) => void err.push(text),
        assets: { boardDir: work, pageScript: null },
        openBrowser: () => undefined
      }
    );
    expect(res.code).toBe(0);
    expect(res.host?.proxyUrl).toBeDefined();
    try {
      const reply = await getHeaders(`${res.host!.proxyUrl}/app`);
      expect(reply.status).toBe(200);
      expect(reply.setCookie).toEqual(['spa_jwt=eyJ.open==; Path=/; SameSite=Lax']);
      expect(received.at(-1)?.cookie).toBe('spa_jwt=eyJ.open==');
    } finally {
      await res.host?.close();
    }
  });

  it('IC9: `deciboard ask` wires --inject-cookie to the proxy', async () => {
    received.length = 0;
    const out: string[] = [];
    const err: string[] = [];
    let stop: ((sig: 'SIGINT' | 'SIGTERM') => void) | undefined;
    const pending = run(
      ['ask', roundPath, '--no-open', '--target', targetUrl, '--inject-cookie', 'spa_jwt=eyJ.ask=='],
      {
        out: (text) => void out.push(text),
        err: (text) => void err.push(text),
        assets: { boardDir: work, pageScript: null },
        openBrowser: () => undefined,
        lockDir: work,
        interrupt: (handler) => {
          stop = handler;
          return () => {
            stop = undefined;
          };
        }
      }
    );
    let boardUrl: string | undefined;
    for (let i = 0; i < 100 && !boardUrl; i += 1) {
      await new Promise((done) => setTimeout(done, 25));
      boardUrl = err.join('').match(/^Board: (\S+)/m)?.[1];
    }
    expect(boardUrl).toBeDefined();
    try {
      const configRes = await fetch(`${new URL(boardUrl!).origin}/__rb/config`);
      const config = (await configRes.json()) as { frame: string };
      const reply = await getHeaders(config.frame);
      expect(reply.status).toBe(200);
      expect(reply.setCookie).toEqual(['spa_jwt=eyJ.ask==; Path=/; SameSite=Lax']);
      expect(received.at(-1)?.cookie).toBe('spa_jwt=eyJ.ask==');
    } finally {
      stop?.('SIGINT');
      await pending;
    }
  });
});
