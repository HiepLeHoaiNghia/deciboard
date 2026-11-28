// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createRegistry, type Registry } from '../registry/registry';
import type { Io } from './io';
import { run } from './run';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');

describe('ask and the hub address', () => {
  let work: string;
  let registry: Registry;
  let roundPath: string;
  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), 'deci-ask-hub-'));
    roundPath = join(work, 'r.round.json');
    writeFileSync(roundPath, readFileSync(apiRound));
    registry = createRegistry(join(work, 'home'));
  });
  afterEach(() => rmSync(work, { recursive: true, force: true }));

  const ask = async (withRegistry: boolean) => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = {
      out: (text) => void out.push(text),
      err: (text) => void err.push(text),
      assets: { boardDir: work, pageScript: null },
      openBrowser: () => undefined,
      lockDir: mkdtempSync(join(tmpdir(), 'rb-lock-')),
      ...(withRegistry ? { registry } : {})
    };
    const result = await run(['ask', roundPath, '--no-open', '--timeout', '1s'], io);
    return { out, err: err.join(''), code: result.code };
  };

  it('I1: with a hub running it prints its address after the board address, on stderr only; stdout stays one JSON document', async () => {
    registry.writeHub({ pid: process.pid, port: 4700 });
    const seen = await ask(true);
    expect(seen.code).toBe(3);
    const lines = seen.err.split('\n');
    expect(lines[0]).toMatch(/^Board: http:\/\/127\.0\.0\.1:\d+\/__rb\/$/);
    expect(seen.err).toContain('Hub: http://127.0.0.1:4700/');
    expect(lines.findIndex((line) => line.startsWith('Hub:'))).toBeGreaterThan(0);
    expect(() => JSON.parse(seen.out.join(''))).not.toThrow();
    expect(seen.out.join('')).not.toContain('Hub:');
  });

  it('I1: with no hub, or no registry at all, it prints no Hub line', async () => {
    expect((await ask(true)).err).not.toContain('Hub:');
    registry.writeHub({ pid: process.pid, port: 4700 });
    expect((await ask(false)).err).not.toContain('Hub:');
  });

  it('I1: the board it opened is in the registry while it waits and gone when ask returns', async () => {
    registry.writeHub({ pid: process.pid, port: 4700 });
    const during: string[] = [];
    const watcher = setInterval(() => {
      for (const view of registry.list({ now: Date.now() })) during.push(view.title);
    }, 50);
    await ask(true);
    clearInterval(watcher);
    expect(during.length).toBeGreaterThan(0);
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });
});
