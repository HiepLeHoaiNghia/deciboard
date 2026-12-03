// @vitest-environment node
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createRegistry, type Registry } from '../registry/registry';
import { createDeciboardMcpServer } from './server';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const RAW_SECRET = 'mcp-secret-9f3a';
const SECRET = `eyJ.${RAW_SECRET}==`;
const SSR_SECRET = 'mcp-ssr-secret-77';

type TextResult = { content: { type: string; text: string }[]; isError?: boolean };

const getHeaders = (url: string): Promise<{ status: number; setCookie: string[] | undefined }> =>
  new Promise((resolve, reject) => {
    const req = request(url, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode ?? 0, setCookie: res.headers['set-cookie'] }));
    });
    req.on('error', reject);
    req.end();
  });

describe('MCP deciboard_present_round injectCookie parameter', () => {
  let target: Server;
  let targetUrl: string;
  const received: IncomingHttpHeaders[] = [];

  let dir: string;
  let roundPath: string;
  let registry: Registry;
  let client: Client;

  beforeAll(async () => {
    target = createServer((req, res) => {
      received.push(req.headers);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body><h1>MCP Target</h1></body></html>');
    });
    await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
    targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}/app`;
  });

  afterAll(async () => {
    target.closeAllConnections();
    await new Promise((done) => target.close(done));
  });

  beforeEach(async () => {
    received.length = 0;
    dir = mkdtempSync(join(tmpdir(), 'deci-mcp-ic-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
    registry = createRegistry(join(dir, 'home'));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createDeciboardMcpServer(dir, registry).connect(serverSide);
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientSide);
  });

  afterEach(async () => {
    for (const board of registry.list({ now: Date.now() })) {
      await fetch(`http://127.0.0.1:${board.port}/__rb/answers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${board.port}` },
        body: JSON.stringify({
          submit: true,
          answers: { 'API-1': { answer: 'rest', note: '', timestamp: '2026-12-02T00:00:00.000Z' } }
        })
      }).catch(() => undefined);
    }
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const call = (args: Record<string, unknown>, timeout = 15_000) =>
    client.callTool(
      { name: 'deciboard_present_round', arguments: { roundPath, autoOpen: false, ...args } },
      undefined,
      { timeout }
    ) as Promise<TextResult>;

  it('M0: exposes injectCookie in deciboard_present_round tool schema', async () => {
    const { tools } = await client.listTools();
    const present = tools.find((t) => t.name === 'deciboard_present_round');
    expect(present?.inputSchema.properties).toHaveProperty('injectCookie');
  });

  it('M1: refuses injectCookie without target and opens no board', async () => {
    const result = await call({ injectCookie: `jwt=${SECRET}` }, 2_000);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('target');
    expect(result.content[0].text).not.toContain(SECRET);
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });

  it('M2: rejects malformed injectCookie values, non-ASCII/C1 chars, and reserved attributes with MCP label and without leaking secrets', async () => {
    const badInputs = [
      '',
      `bad name=${SECRET}`,
      RAW_SECRET,
      `eyJ.${RAW_SECRET}=`,
      `${RAW_SECRET}/a==`,
      `Bearer ${RAW_SECRET}==`,
      `jwt=${SECRET}\r\nX-Evil: 1`,
      `jwt=${RAW_SECRET}\x85next`,
      `jwt=${RAW_SECRET}\u2028line-sep`,
      `jwt=${RAW_SECRET}\u010d\u010a`,
      `jwt=\u201c${RAW_SECRET}\u201d`,
      `Path=/admin`
    ];
    for (const bad of badInputs) {
      const result = await call({ target: targetUrl, injectCookie: bad }, 2_000);
      expect(result.isError, JSON.stringify(bad)).toBe(true);
      expect(result.content[0].text, JSON.stringify(bad)).not.toContain(RAW_SECRET);
      expect(result.content[0].text, JSON.stringify(bad)).toContain('injectCookie');
      expect(result.content[0].text, JSON.stringify(bad)).not.toContain('--inject-cookie');
    }
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });

  it('M3: passes injectCookie to the proxy (emitting Set-Cookie only for injectCookie, not cookie) and returns decisions without leaking secrets', async () => {
    const pending = call({
      target: targetUrl,
      cookie: `ssr_sid=${SSR_SECRET}`,
      injectCookie: `jwt=${SECRET}; theme=dark`
    });
    pending.catch(() => undefined);

    let port: number | undefined;
    for (let tries = 0; tries < 100 && port === undefined; tries += 1) {
      await new Promise((done) => setTimeout(done, 50));
      port = registry.list({ now: Date.now() })[0]?.port;
    }
    expect(port).toBeDefined();

    const config = (await (await fetch(`http://127.0.0.1:${port}/__rb/config`)).json()) as { frame: string };
    const reply = await getHeaders(config.frame);
    expect(reply.status).toBe(200);
    expect(reply.setCookie).toEqual([
      `jwt=${SECRET}; Path=/; SameSite=Lax`,
      'theme=dark; Path=/; SameSite=Lax'
    ]);
    expect(JSON.stringify(reply.setCookie)).not.toContain(SSR_SECRET);
    expect(received.at(-1)?.cookie).toBe(`ssr_sid=${SSR_SECRET}; jwt=${SECRET}; theme=dark`);

    await fetch(`http://127.0.0.1:${port}/__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
      body: JSON.stringify({
        submit: true,
        answers: { 'API-1': { answer: 'rest', note: '', timestamp: '2026-12-02T00:00:00.000Z' } }
      })
    });

    const result = await pending;
    expect(result.isError).not.toBe(true);
    expect(result.content[0].text).not.toContain(SECRET);
    expect(result.content[0].text).not.toContain(SSR_SECRET);
  });
});
