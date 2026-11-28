// @vitest-environment node
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { loadRound } from '../host/round-file';
import { createRegistry, type Registry } from '../registry/registry';
import { parseArgs } from './args';
import type { Io } from './io';
import { run } from './run';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const at = '2026-11-07T00:00:00.000Z';

describe('open --wait with a round that already has answers', () => {
  let dir: string;
  let roundPath: string;
  let registry: Registry;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-open-wait-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
    registry = createRegistry(join(dir, 'home'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const answered = async (value: string) => {
    const round = await loadRound(roundPath);
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, { 'API-1': { answer: value, note: '', timestamp: at } }, at));
  };
  const env = () => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, registry };
    return { io, out, err };
  };

  it('O1: it refuses with exit code 4 and the plain-words refusal, builds no board, and prints nothing on stdout', async () => {
    await answered('rest');
    const o = env();
    const started = Date.now();
    const result = await run(['open', roundPath, '--wait', '--port', '0'], o.io);
    expect(result.code).toBe(4);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(o.err.join('')).toMatch(/ask the person/i);
    expect(o.err.join('')).toContain('--reuse');
    expect(o.err.join('')).toContain('--fresh');
    expect(o.out.join('')).toBe('');
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });

  it('O2: --reuse prints the old decisions as JSON, marked reused, exits 0 and builds no board', async () => {
    await answered('graphql');
    const o = env();
    expect((await run(['open', roundPath, '--wait', '--reuse', '--port', '0'], o.io)).code).toBe(0);
    const body = JSON.parse(o.out.join(''));
    expect(body).toMatchObject({ status: 'answered', reused: true, roundId: 'api-style' });
    expect(body.decisions.map((d: { answer: string }) => d.answer)).toEqual(['graphql']);
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });

  it('O3: --fresh keeps the old file, asks again, and prints what the person answers this time', async () => {
    await answered('rest');
    const old = readFileSync(answersPathOf(roundPath), 'utf8');
    const o = env();
    const pending = run(['open', roundPath, '--wait', '--fresh', '--port', '0'], o.io);
    let port: number | undefined;
    for (let tries = 0; tries < 100 && port === undefined; tries += 1) {
      await new Promise((done) => setTimeout(done, 50));
      port = registry.list({ now: Date.now() })[0]?.port;
    }
    expect(port, 'a board was opened').toBeDefined();
    await fetch(`http://127.0.0.1:${port}/__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
      body: JSON.stringify({ submit: true, answers: { 'API-1': { answer: 'graphql', note: '', timestamp: new Date().toISOString() } } })
    });
    expect((await pending).code).toBe(0);
    const text = o.out.join('');
    expect(text).toContain('"answer": "graphql"');
    const kept = /\.answers\.\d{8}T\d{6}Z\.json/.exec(o.err.join('') + text)?.[0];
    expect(kept, 'the kept file is named').toBeDefined();
    expect(readFileSync(join(dir, `r.round${kept}`), 'utf8')).toBe(old);
  });

  it('O4: --reuse and --fresh only go with --wait, and not together', () => {
    expect(parseArgs(['open', 'r.json', '--wait', '--reuse'])).toMatchObject({ kind: 'open', wait: true, reuse: true, fresh: false });
    expect(parseArgs(['open', 'r.json', '--wait', '--fresh'])).toMatchObject({ kind: 'open', wait: true, reuse: false, fresh: true });
    expect(parseArgs(['open', 'r.json'])).toMatchObject({ reuse: false, fresh: false });
    for (const argv of [['open', 'r.json', '--reuse'], ['open', 'r.json', '--fresh'], ['open', 'r.json', '--wait', '--reuse', '--fresh']]) {
      const parsed = parseArgs(argv);
      expect(parsed.kind, argv.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message).toMatch(/--wait|together|reuse.*fresh/i);
    }
  });
});
