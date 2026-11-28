// @vitest-environment node
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { loadRound } from '../host/round-file';
import { createRegistry, type Registry } from '../registry/registry';
import { createDeciboardMcpServer } from './server';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const at = '2026-11-07T00:00:00.000Z';

type Text = { content: { type: string; text: string }[]; isError?: boolean };

describe('the MCP tool with a round that already has answers', () => {
  let dir: string;
  let roundPath: string;
  let registry: Registry;
  let client: Client;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-mcp-stale-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
    registry = createRegistry(join(dir, 'home'));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createDeciboardMcpServer(dir, registry).connect(serverSide);
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientSide);
  });
  afterEach(async () => {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const answered = async (value: string) => {
    const round = await loadRound(roundPath);
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, { 'API-1': { answer: value, note: '', timestamp: at } }, at));
  };
  const call = (args: Record<string, unknown>) =>
    client.callTool({ name: 'deciboard_present_round', arguments: { roundPath, autoOpen: false, ...args } }, undefined, { timeout: 15_000 }) as Promise<Text>;
  const boards = () => registry.list({ now: Date.now() });

  it('M1: with no argument it refuses, says what to do, and opens no board', async () => {
    await answered('rest');
    const started = Date.now();
    const result = await call({});
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(result.isError).toBe(true);
    const text = result.content[0].text;
    expect(text).toContain(answersPathOf(roundPath));
    expect(text).toMatch(/ask the person/i);
    expect(text).toContain('reuse: true');
    expect(text).toContain('fresh: true');
    expect(boards()).toEqual([]);
  });

  it('M2: reuse hands back the old decisions, marked as reused, with no board and no address', async () => {
    await answered('graphql');
    const result = await call({ reuse: true });
    expect(result.isError).not.toBe(true);
    const body = JSON.parse(result.content[0].text);
    expect(body).toMatchObject({ status: 'answered', reused: true, url: null, roundId: 'api-style' });
    expect(body.decisions.map((d: { item: string; answer: string }) => `${d.item}=${d.answer}`)).toEqual(['API-1=graphql']);
    expect(boards()).toEqual([]);
  });

  it('M3: fresh keeps the old file, asks again, and returns what the person answers this time', async () => {
    await answered('rest');
    const old = readFileSync(answersPathOf(roundPath), 'utf8');
    const pending = call({ fresh: true });
    let port: number | undefined;
    for (let tries = 0; tries < 100 && port === undefined; tries += 1) {
      await new Promise((done) => setTimeout(done, 50));
      port = boards()[0]?.port;
    }
    expect(port, 'a board was opened for the new question').toBeDefined();
    const posted = await fetch(`http://127.0.0.1:${port}/__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
      body: JSON.stringify({ submit: true, answers: { 'API-1': { answer: 'graphql', note: '', timestamp: new Date().toISOString() } } })
    });
    expect(posted.status).toBe(200);
    const body = JSON.parse((await pending).content[0].text);
    expect(body.decisions.map((d: { answer: string }) => d.answer)).toEqual(['graphql']);
    expect(body.keptAs).toMatch(/\.answers\.\d{8}T\d{6}Z\.json$/);
    expect(readFileSync(body.keptAs, 'utf8')).toBe(old);
    expect(readdirSync(dir).filter((name) => /answers\.\d{8}T/.test(name))).toHaveLength(1);
  });

  it('M4: reuse and fresh together is an error result, and nothing is touched', async () => {
    await answered('rest');
    const before = readFileSync(answersPathOf(roundPath), 'utf8');
    const result = await call({ reuse: true, fresh: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/reuse.*fresh|fresh.*reuse/i);
    expect(readFileSync(answersPathOf(roundPath), 'utf8')).toBe(before);
    expect(boards()).toEqual([]);
  });

  it('M5: a round with no answers yet still opens a board as before (reuse and fresh change nothing)', async () => {
    const pending = call({ reuse: true });
    let port: number | undefined;
    for (let tries = 0; tries < 100 && port === undefined; tries += 1) {
      await new Promise((done) => setTimeout(done, 50));
      port = boards()[0]?.port;
    }
    expect(port, 'a board was opened').toBeDefined();
    await fetch(`http://127.0.0.1:${port}/__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
      body: JSON.stringify({ submit: true, answers: { 'API-1': { answer: 'rest', note: '', timestamp: new Date().toISOString() } } })
    });
    const body = JSON.parse((await pending).content[0].text);
    expect(body.status).toBe('answered');
    expect(body.reused).toBeUndefined();
  });
});
