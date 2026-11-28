// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, option, roundOf } from '../core/lint-test-rounds';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { loadRound } from '../host/round-file';
import { createRegistry, type Registry } from '../registry/registry';
import { createDeciboardMcpServer } from './server';

vi.mock('../core/lint-promoted', () => ({ PROMOTED_RULES: ['why-too-long', 'single-option'] }));

type Text = { content: { type: string; text: string }[]; isError?: boolean };

describe('the MCP tool with the quality rules', () => {
  let dir: string;
  let registry: Registry;
  let client: Client;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'deci-mcp-lint-'));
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

  const write = (name: string, round: unknown) => {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(round));
    return path;
  };
  const call = (args: Record<string, unknown>) =>
    client.callTool({ name: 'deciboard_present_round', arguments: { autoOpen: false, ...args } }, undefined, { timeout: 15_000 }) as Promise<Text>;

  it('A4: a promoted rule refuses the round with every violation and its fix, and no board is built', async () => {
    const roundPath = write('bad.json', roundOf([item('I-1', { why: 'x'.repeat(700) }), item('I-2', { options: [option('a')] })]));
    const result = await call({ roundPath });
    expect(result.isError).toBe(true);
    const text = result.content[0].text;
    expect(text).toContain('why-too-long');
    expect(text).toContain('single-option');
    expect((text.match(/Fix:/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });

  it('A4b: a round that only breaks a warning rule goes through (here: answered, so reuse returns at once) and its JSON keeps its keys', async () => {
    const roundPath = write('dup.json', roundOf([item('I-1', { options: [option('a', 'Same'), option('b', 'same')] })]));
    const round = await loadRound(roundPath);
    await writeAnswersFile(
      answersPathOf(roundPath),
      answersFileOf(round, { 'I-1': { answer: 'a', note: '', timestamp: '2026-11-07T00:00:00.000Z' } }, '2026-11-07T00:00:00.000Z')
    );
    const result = await call({ roundPath, reuse: true });
    expect(result.isError).not.toBe(true);
    expect(Object.keys(JSON.parse(result.content[0].text))).toEqual(expect.arrayContaining(['status', 'roundId', 'title', 'decisions']));
  });
});
