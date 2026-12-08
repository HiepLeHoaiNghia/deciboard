// living-docs-exempt — spec only; docs/revision-requests.md is updated in the same change.
// @vitest-environment node
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { itemHashOf } from '../host/item-hash';
import { loadRound } from '../host/round-file';
import { createRegistry, type Registry } from '../registry/registry';
import { createDeciboardMcpServer } from './server';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const at = '2026-11-09T10:00:00.000Z';
const ask = { item: 'API-1', kind: 'revision', reasons: ['Needs an example'], note: 'give an example', timestamp: at };

type Text = { content: { type: string; text: string }[]; isError?: boolean };

describe('the MCP tool and a revision request', () => {
  let dir: string;
  let roundPath: string;
  let registry: Registry;
  let client: Client;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-mcp-revision-'));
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
  const call = () => client.callTool({ name: 'deciboard_present_round', arguments: { roundPath, autoOpen: false } }, undefined, { timeout: 15_000 }) as Promise<Text>;

  it('W4: a pending call returns status revision-requested with the feedback within two seconds of the request, and it is not an error', async () => {
    const pending = call();
    let port: number | undefined;
    for (let tries = 0; tries < 100 && port === undefined; tries += 1) {
      await new Promise((done) => setTimeout(done, 50));
      port = registry.list({ now: Date.now() })[0]?.port;
    }
    expect(port).toBeDefined();
    await fetch(`http://127.0.0.1:${port}/__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
      body: JSON.stringify({ answers: { 'API-1': { answer: 'rest', note: '', timestamp: at } }, feedback: [ask], submit: true })
    });
    const started = Date.now();
    const result = await pending;
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(result.isError).not.toBe(true);
    const body = JSON.parse(result.content[0].text);
    expect(body).toMatchObject({ status: 'revision-requested', roundId: 'api-style' });
    expect(body.feedback[0]).toMatchObject({ item: 'API-1', note: 'give an example' });
    expect(body.decisions.map((d: { answer: string }) => d.answer)).toEqual(['rest']);
  });

  it('W6: a round whose request has not been acted on (the item is unchanged) is refused with the item named, and no board opens', async () => {
    const round = await loadRound(roundPath);
    const answers = { 'API-1': { answer: 'rest', note: '', timestamp: at } };
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, answers, at, { feedback: [{ ...ask, kind: 'revision', itemHash: itemHashOf(round.items[0]) }] }));
    const result = await call();
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('API-1');
    expect(result.content[0].text).toMatch(/revis/i);
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });
});
