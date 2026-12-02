// @vitest-environment node
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { loadRound } from '../host/round-file';
import { createDeciboardMcpServer } from '../mcp/server';
import { createRegistry } from '../registry/registry';
import { parseArgs, USAGE } from './args';
import type { Io } from './io';
import { run } from './run';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const hostRound = join(import.meta.dirname, '../host/fixtures/round.json');

describe('CLI argument parsing for --public-url and --public-frame-url', () => {
  it('parses and normalizes --public-url and --public-frame-url for open and ask', () => {
    expect(parseArgs(['open', 'r.json', '--public-url', 'https://Board.TryCloudflare.COM/'])).toMatchObject({
      kind: 'open',
      publicUrl: 'https://board.trycloudflare.com'
    });
    expect(
      parseArgs([
        'open',
        'r.json',
        '--target',
        'http://127.0.0.1:3000/',
        '--public-url=https://board.trycloudflare.com:443/',
        '--public-frame-url=https://frame.trycloudflare.com/'
      ])
    ).toMatchObject({
      kind: 'open',
      publicUrl: 'https://board.trycloudflare.com',
      publicFrameUrl: 'https://frame.trycloudflare.com'
    });
    expect(
      parseArgs([
        'ask',
        'r.json',
        '--target',
        'http://127.0.0.1:3000/',
        '--public-url',
        'https://board.example.com:8443',
        '--public-frame-url',
        'https://frame.example.com:8443'
      ])
    ).toMatchObject({
      kind: 'ask',
      publicUrl: 'https://board.example.com:8443',
      publicFrameUrl: 'https://frame.example.com:8443'
    });
    expect(parseArgs(['open', 'r.json'])).not.toHaveProperty('publicUrl');
    expect(parseArgs(['ask', 'r.json'])).not.toHaveProperty('publicUrl');
  });

  it.each([
    [['open', 'r.json', '--public-url', 'not-a-url'], /URL/i],
    [['open', 'r.json', '--public-url', 'ftp://board.example.com'], /http/i],
    [['open', 'r.json', '--public-url', 'https://board.example.com/custom'], /path/i],
    [['open', 'r.json', '--public-url', 'https://board.example.com/?a=1'], /query/i],
    [['open', 'r.json', '--public-url', 'https://board.example.com/#x'], /hash|fragment/i],
    [['open', 'r.json', '--public-url', 'https://u:p@board.example.com'], /credential/i],
    [['open', 'r.json', '--public-url'], /--public-url/],
    [['ask', 'r.json', '--public-url', 'https://board.example.com/sub'], /path/i],
    [['open', 'r.json', '--target', 'http://127.0.0.1:3000', '--public-frame-url', 'https://frame.example.com'], /--public-url/],
    [['open', 'r.json', '--public-url', 'https://board.example.com', '--public-frame-url', 'https://frame.example.com'], /--target/],
    [
      [
        'open',
        'r.json',
        '--target',
        'http://127.0.0.1:3000',
        '--no-inject',
        '--public-url',
        'https://board.example.com',
        '--public-frame-url',
        'https://frame.example.com'
      ],
      /--no-inject/
    ],
    [
      [
        'ask',
        'r.json',
        '--target',
        'http://127.0.0.1:3000',
        '--public-url',
        'https://board.example.com/',
        '--public-frame-url',
        'https://BOARD.example.com:443'
      ],
      /single-origin/i
    ]
  ])('refuses invalid public flags %j', (argv, pattern) => {
    const parsed = parseArgs(argv);
    expect(parsed.kind).toBe('error');
    const message = parsed.kind === 'error' ? parsed.message : '';
    expect(message).not.toContain('Unknown option');
    expect(message).toMatch(pattern);
  });

  it('documents --public-url and --public-frame-url in USAGE', () => {
    expect(USAGE).toContain('--public-url');
    expect(USAGE).toContain('--public-frame-url');
  });
});

describe('CLI output and MCP integration for public tunnel modes', () => {
  let work: string;
  let target: Server;
  let targetUrl: string;
  let goodRound: string;

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), 'rb-cli-pub-'));
    goodRound = join(work, 'good.json');
    writeFileSync(goodRound, readFileSync(hostRound));
    target = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1>App</h1></body></html>');
    });
    await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
    targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    target.closeAllConnections();
    await new Promise((done) => target.close(done));
    rmSync(work, { recursive: true, force: true });
  });

  const makeIo = (): { out: string[]; err: string[]; io: Io } => {
    const out: string[] = [];
    const err: string[] = [];
    return {
      out,
      err,
      io: {
        out: (text) => void out.push(text),
        err: (text) => void err.push(text),
        assets: { boardDir: work, pageScript: null },
        openBrowser: () => undefined,
        lockDir: mkdtempSync(join(work, 'lock-'))
      }
    };
  };

  it('open prints Board and Public in single-tunnel mode, plus Proxy and Public frame in dual-tunnel mode', async () => {
    const single = makeIo();
    const res1 = await run(
      ['open', goodRound, '--port', '0', '--target', `${targetUrl}/`, '--public-url', 'https://board.trycloudflare.com'],
      single.io
    );
    try {
      expect(res1.code).toBe(0);
      const out = single.out.join('');
      expect(out).toMatch(/Board:\s+http:\/\/127\.0\.0\.1:\d+\/__rb\//);
      expect(out).toMatch(/Public:\s+https:\/\/board\.trycloudflare\.com\/__rb\//);
      expect(out).not.toContain('Public frame:');
    } finally {
      await res1.host?.close();
    }

    const dual = makeIo();
    const res2 = await run(
      [
        'open',
        goodRound,
        '--port',
        '0',
        '--target',
        `${targetUrl}/`,
        '--public-url',
        'https://board.trycloudflare.com',
        '--public-frame-url',
        'https://frame.trycloudflare.com'
      ],
      dual.io
    );
    try {
      expect(res2.code).toBe(0);
      const out = dual.out.join('');
      expect(out).toMatch(/Board:\s+http:\/\/127\.0\.0\.1:\d+\/__rb\//);
      expect(out).toMatch(/Public:\s+https:\/\/board\.trycloudflare\.com\/__rb\//);
      expect(out).toMatch(/Proxy:\s+http:\/\/127\.0\.0\.1:\d+/);
      expect(out).toMatch(/Public frame:\s+https:\/\/frame\.trycloudflare\.com/);
    } finally {
      await res2.host?.close();
    }
  });

  it('ask prints Board first, then Public, and Proxy + Public frame in dual-tunnel mode', async () => {
    const roundPath = join(work, 'ask-dual.round.json');
    copyFileSync(apiRound, roundPath);
    const io = makeIo();
    const running = run(
      [
        'ask',
        roundPath,
        '--no-open',
        '--target',
        `${targetUrl}/`,
        '--public-url',
        'https://board.trycloudflare.com',
        '--public-frame-url',
        'https://frame.trycloudflare.com'
      ],
      io.io
    );
    let done = false;
    void running.then(() => {
      done = true;
    });
    for (let i = 0; i < 100 && !done && !io.err.join('').includes('Waiting'); i += 1) {
      await new Promise((r) => setTimeout(r, 25));
    }
    const stderr = io.err.join('');
    expect(stderr.startsWith('Board: http://127.0.0.1:')).toBe(true);
    expect(stderr).toContain('Public: https://board.trycloudflare.com/__rb/');
    expect(stderr).toMatch(/Proxy: http:\/\/127\.0\.0\.1:\d+/);
    expect(stderr).toContain('Public frame: https://frame.trycloudflare.com');

    const round = await loadRound(roundPath);
    const at = '2026-12-02T00:00:00.000Z';
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, { 'API-1': { answer: 'rest', note: '', timestamp: at } }, at));
    expect((await running).code).toBe(0);
  });

  it('MCP deciboard_present_round validates and wires publicUrl and publicFrameUrl', async () => {
    const mcpDir = mkdtempSync(join(work, 'mcp-'));
    const roundPath = join(mcpDir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
    const registry = createRegistry(join(mcpDir, 'home'));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createDeciboardMcpServer(mcpDir, registry).connect(serverSide);
    const client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientSide);

    try {
      const tools = await client.listTools();
      const present = tools.tools.find((t) => t.name === 'deciboard_present_round');
      const props = (present?.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties ?? {};
      expect(props).toHaveProperty('publicUrl');
      expect(props).toHaveProperty('publicFrameUrl');

      type TextResult = { content: { type: string; text: string }[]; isError?: boolean };
      const bad = (await client.callTool({
        name: 'deciboard_present_round',
        arguments: { roundPath, autoOpen: false, publicFrameUrl: 'https://frame.trycloudflare.com' }
      })) as TextResult;
      expect(bad.isError).toBe(true);

      const badSame = (await client.callTool({
        name: 'deciboard_present_round',
        arguments: {
          roundPath,
          target: `${targetUrl}/`,
          autoOpen: false,
          publicUrl: 'https://board.trycloudflare.com',
          publicFrameUrl: 'https://board.trycloudflare.com/'
        }
      })) as TextResult;
      expect(badSame.isError).toBe(true);

      const pending = client.callTool(
        {
          name: 'deciboard_present_round',
          arguments: {
            roundPath,
            target: `${targetUrl}/`,
            autoOpen: false,
            publicUrl: 'https://board.trycloudflare.com'
          }
        },
        undefined,
        { timeout: 15_000 }
      ) as Promise<TextResult>;

      let port: number | undefined;
      for (let i = 0; i < 100 && port === undefined; i += 1) {
        await new Promise((done) => setTimeout(done, 50));
        port = registry.list({ now: Date.now() })[0]?.port;
      }
      expect(port).toBeDefined();

      // Verify the running host accepts the public Host + Origin over HTTP
      const ans = await new Promise<{ status: number }>((resolve, reject) => {
        const req = request(
          `http://127.0.0.1:${port}/__rb/answers`,
          {
            method: 'POST',
            headers: {
              host: 'board.trycloudflare.com',
              origin: 'https://board.trycloudflare.com',
              'content-type': 'application/json'
            }
          },
          (res) => {
            res.resume();
            res.on('end', () => resolve({ status: res.statusCode ?? 0 }));
          }
        );
        req.on('error', reject);
        req.end(
          JSON.stringify({
            submit: true,
            answers: { 'API-1': { answer: 'rest', note: '', timestamp: '2026-12-02T00:00:00.000Z' } }
          })
        );
      });
      if (ans.status !== 200) {
        // Unblock pending MCP host so test tears down cleanly on red runs
        const round = await loadRound(roundPath);
        const at = '2026-12-02T00:00:00.000Z';
        await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, { 'API-1': { answer: 'rest', note: '', timestamp: at } }, at));
        await pending;
      }
      expect(ans.status).toBe(200);

      const result = await pending;
      expect(result.isError).not.toBe(true);
      expect(JSON.parse(result.content[0].text)).toMatchObject({ status: 'answered' });

      // Mode C dual-tunnel through MCP: verifies per-request config.frame and two-origin isolation
      const dualRound = join(mcpDir, 'dual.round.json');
      copyFileSync(apiRound, dualRound);
      const pendingDual = client.callTool(
        {
          name: 'deciboard_present_round',
          arguments: {
            roundPath: dualRound,
            target: `${targetUrl}/`,
            autoOpen: false,
            publicUrl: 'https://board.trycloudflare.com',
            publicFrameUrl: 'https://frame.trycloudflare.com'
          }
        },
        undefined,
        { timeout: 15_000 }
      ) as Promise<TextResult>;

      let dualPort: number | undefined;
      for (let i = 0; i < 100 && dualPort === undefined; i += 1) {
        await new Promise((done) => setTimeout(done, 50));
        dualPort = registry.list({ now: Date.now() }).find((entry) => entry.port !== port)?.port;
      }
      expect(dualPort).toBeDefined();

      const getJson = (reqPort: number, headers: Record<string, string>) =>
        new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
          const req = request(`http://127.0.0.1:${reqPort}/__rb/config`, { headers }, (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
          });
          req.on('error', reject);
          req.end();
        });
      const pubCfg = await getJson(dualPort as number, { host: 'board.trycloudflare.com' });
      const locCfg = await getJson(dualPort as number, {});
      expect(pubCfg.body.frame).toBe('https://frame.trycloudflare.com/');
      expect(String(locCfg.body.frame)).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);

      const postDual = (origin: string) =>
        new Promise<number>((resolve, reject) => {
          const req = request(
            `http://127.0.0.1:${dualPort}/__rb/answers`,
            {
              method: 'POST',
              headers: { host: 'board.trycloudflare.com', origin, 'content-type': 'application/json' }
            },
            (res) => {
              res.resume();
              res.on('end', () => resolve(res.statusCode ?? 0));
            }
          );
          req.on('error', reject);
          req.end(
            JSON.stringify({
              submit: true,
              answers: { 'API-1': { answer: 'graphql', note: '', timestamp: '2026-12-02T00:00:00.000Z' } }
            })
          );
        });
      expect(await postDual('https://frame.trycloudflare.com')).toBe(403);
      expect(await postDual('https://board.trycloudflare.com')).toBe(200);
      const dualResult = await pendingDual;
      expect(dualResult.isError).not.toBe(true);
      expect(JSON.parse(dualResult.content[0].text)).toMatchObject({ status: 'answered' });
    } finally {
      await client.close();
    }
  }, 15_000);
});
