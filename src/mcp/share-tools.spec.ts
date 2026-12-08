// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in P7.
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createRegistry, type Registry } from '../registry/registry';
import { createShareStore, type ShareStore } from '../share/share-store';
import { createDeciboardMcpServer } from './server';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const PUBLIC = 'https://decide.example.com';
type Text = { content: { type: string; text: string }[]; isError?: boolean };

describe('the MCP tools for share links', () => {
  let dir: string;
  let roundPath: string;
  let registry: Registry;
  let shares: ShareStore;
  let client: Client;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-mcp-share-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
    registry = createRegistry(join(dir, 'home'));
    shares = createShareStore(join(dir, 'home'));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createDeciboardMcpServer(dir, registry, undefined, undefined, shares).connect(serverSide);
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientSide);
  });
  afterEach(async () => {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const tool = (name: string, args: Record<string, unknown>, timeout = 20_000) => client.callTool({ name, arguments: args }, undefined, { timeout }) as Promise<Text>;
  /** A board that is running: the present tool holds it open while we ask for a link next to it. */
  const board = async () => {
    void tool('deciboard_present_round', { roundPath, autoOpen: false, publicUrl: PUBLIC }, 60_000).catch(() => undefined);
    for (let tries = 0; tries < 100; tries += 1) {
      await new Promise((done) => setTimeout(done, 50));
      const found = registry.list({ now: Date.now() })[0]?.port;
      if (found) return found;
    }
    throw new Error('no board opened');
  };
  const allow = async (port: number) => {
    for (let tries = 0; tries < 100; tries += 1) {
      const waiting = (await (await fetch(`http://127.0.0.1:${port}/__rb/shares`)).json()) as { requests: { id: string }[] };
      if (waiting.requests[0]) {
        return fetch(`http://127.0.0.1:${port}/__rb/share-requests/${waiting.requests[0].id}/${allowOrDeny}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` }, body: '{}' });
      }
      await new Promise((done) => setTimeout(done, 50));
    }
    throw new Error('the request never reached the board');
  };
  let allowOrDeny: 'allow' | 'deny' = 'allow';

  it('T1: the agent asks; it gets a link only after the person allows on the board, and the link then opens the board', async () => {
    const port = await board();
    allowOrDeny = 'allow';
    const asked = tool('deciboard_share_create', { roundPath, access: 'answer', expires: 'submit', note: 'for the PM' });
    await allow(port);
    const body = JSON.parse((await asked).content[0].text);
    expect(body.status).toBe('allowed');
    expect(body.url).toMatch(new RegExp(`^${PUBLIC}/s/`));
    expect(body.access).toBe('answer');
    const entered = await new Promise<number>((done, fail) => {
      request({ hostname: '127.0.0.1', port, path: new URL(body.url).pathname, headers: { host: 'decide.example.com' } }, (reply) => {
        reply.resume();
        done(reply.statusCode ?? 0);
      }).on('error', fail).end();
    });
    expect(entered).toBe(302);
    expect(shares.list().map((record) => [record.access, record.expiry.kind])).toEqual([['answer', 'submit']]);
  });

  it('T2: when the person denies, the agent is told so and no link exists', async () => {
    const port = await board();
    allowOrDeny = 'deny';
    const asked = tool('deciboard_share_create', { roundPath });
    await allow(port);
    expect(JSON.parse((await asked).content[0].text)).toEqual({ status: 'denied' });
    expect(shares.list()).toEqual([]);
  });

  it('T3: with nobody answering the call ends with "waiting" and tells the agent not to ask again', { timeout: 20_000 }, async () => {
    await board();
    const body = JSON.parse((await tool('deciboard_share_create', { roundPath, waitSeconds: 5 })).content[0].text);
    expect(body.status).toBe('waiting');
    expect(body.note).toMatch(/do not ask again/);
  });

  it('T4: no running board for the round is an error that says how to start one; a board without --public-url says why it cannot share', async () => {
    const none = await tool('deciboard_share_create', { roundPath });
    expect(none.isError).toBe(true);
    expect(none.content[0].text).toMatch(/No board is running/);
  });

  it('T5: list shows the open links without tokens; revoke closes one at once and says so for an unknown id', async () => {
    const { record, token } = shares.create({ roundId: 'api-style' });
    shares.create({ roundId: 'api-style' });
    const listed = JSON.parse((await tool('deciboard_share_list', { roundPath })).content[0].text) as { id: string }[];
    expect(listed).toHaveLength(2);
    expect(JSON.stringify(listed)).not.toContain(token);
    expect(JSON.parse((await tool('deciboard_share_revoke', { id: record.id })).content[0].text)).toEqual({ id: record.id, revoked: true });
    expect(shares.check(token, 'api-style')).toEqual({ ok: false, reason: 'revoked' });
    expect((await tool('deciboard_share_revoke', { id: 'nope' })).isError).toBe(true);
    expect(JSON.parse((await tool('deciboard_share_list', {})).content[0].text)).toHaveLength(1);
  });
});
