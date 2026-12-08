// living-docs-exempt — spec only; docs/revision-requests.md is updated in the same change.
// @vitest-environment node
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { itemHashOf } from '../host/item-hash';
import { loadRound } from '../host/round-file';
import { createRegistry, type Registry } from '../registry/registry';
import type { Io } from './io';
import { run } from './run';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const at = '2026-11-09T10:00:00.000Z';
const ask = { item: 'API-1', kind: 'revision', reasons: ['Unclear wording'], note: 'say which database', timestamp: at };

describe.each([
  ['ask', (path: string) => ['ask', path, '--no-open']],
  ['open --wait', (path: string) => ['open', path, '--wait', '--port', '0']]
])('%s and a revision request', (name, argvOf) => {
  let dir: string;
  let roundPath: string;
  let registry: Registry;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-ask-revision-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
    registry = createRegistry(join(dir, 'home'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const env = () => {
    const lockDir = join(dir, 'locks');
    mkdirSync(lockDir, { recursive: true });
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), assets: { boardDir: dir, pageScript: null }, openBrowser: () => undefined, lockDir, registry };
    return { io, out: () => out.join(''), err: () => err.join('') };
  };
  const port = async () => {
    for (let tries = 0; tries < 100; tries += 1) {
      const found = registry.list({ now: Date.now() })[0]?.port;
      if (found) return found;
      await new Promise((done) => setTimeout(done, 50));
    }
    throw new Error('no board opened');
  };
  const post = async (body: unknown) => {
    const at1 = await port();
    return fetch(`http://127.0.0.1:${at1}/__rb/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${at1}` },
      body: JSON.stringify(body)
    });
  };
  const answer = { 'API-1': { answer: 'rest', note: '', timestamp: at } };
  const jsonOf = (text: string) => JSON.parse(text.slice(text.indexOf('{\n  "status"')));

  it(`W3: ${name} holds a request until the final button, then returns status revision-requested with the feedback, the answer kept (intent change-requested), exit code 6`, async () => {
    const o = env();
    let released = false;
    const pending = run(argvOf(roundPath), o.io).then((result) => {
      released = true;
      return result;
    });
    await post({ answers: answer, feedback: [ask] });
    await new Promise((done) => setTimeout(done, 1_500));
    expect(released).toBe(false);
    await post({ answers: answer, feedback: [ask], submit: true });
    const started = Date.now();
    const result = await pending;
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(result.code).toBe(6);
    const body = jsonOf(o.out());
    expect(body.status).toBe('revision-requested');
    expect(body.feedback).toHaveLength(1);
    expect(body.feedback[0]).toMatchObject({ item: 'API-1', reasons: ['Unclear wording'], note: 'say which database' });
    expect(body.decisions.map((d: { answer: string; intent: string }) => [d.answer, d.intent])).toEqual([['rest', 'change-requested']]);
  });

  it(`W5: after the item was revised, ${name} waits as usual, the file says revised, and the answer ends the wait with exit code 0`, async () => {
    const before = await loadRound(roundPath);
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(before, answer, at, { feedback: [{ ...ask, kind: 'revision', itemHash: itemHashOf(before.items[0]) }] }));
    const changed = JSON.parse(readFileSync(roundPath, 'utf8'));
    changed.items[0].question = 'Which API style, and why?';
    writeFileSync(roundPath, JSON.stringify(changed));
    const o = env();
    const pending = run(argvOf(roundPath), o.io);
    await port();
    expect(JSON.parse(readFileSync(answersPathOf(roundPath), 'utf8')).revised).toEqual(['API-1']);
    await post({ submit: true, answers: { 'API-1': { answer: 'graphql', note: '', timestamp: at } } });
    expect((await pending).code).toBe(0);
    expect(jsonOf(o.out()).status).toBe('answered');
  });

  it(`W6: ${name} refuses a round whose request has not been acted on (the item is unchanged): exit code 4, the item named, no board`, async () => {
    const before = await loadRound(roundPath);
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(before, answer, at, { feedback: [{ ...ask, kind: 'revision', itemHash: itemHashOf(before.items[0]) }] }));
    const o = env();
    const result = await run(argvOf(roundPath), o.io);
    expect(result.code).toBe(4);
    expect(o.err()).toContain('API-1');
    expect(o.err()).toMatch(/revis/i);
    expect(o.out()).toBe('');
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });
});
