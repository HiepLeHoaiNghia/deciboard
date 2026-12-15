// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import type { Round } from '../core/round-types';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { partHashesOf } from '../host/item-hash'; // plan-exempt — a small part of issue 15. living-docs-exempt — spec
import { loadRound } from '../host/round-file';
import type { Interrupt, Io } from './io';
import { run } from './run';

type Signal = Interrupt;

const work = mkdtempSync(join(tmpdir(), 'rb-ask-'));
const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const manyRound = join(import.meta.dirname, '../host/fixtures/round.json');
const givenAt = '2026-11-07T00:00:00.000Z';

let counter = 0;
/** A private copy of a fixture round, so no test shares an answers file with another. */
const roundCopy = (source: string, dir = work): string => {
  counter += 1;
  const path = join(dir, `r${counter}.round.json`);
  writeFileSync(path, readFileSync(source));
  return path;
};

/** Writes the answers file as the board does when the person chooses; `round` defaults to the file on disk. */
const answer = async (
  roundPath: string,
  given: Record<string, { answer: string; note: string }>,
  round?: Round
): Promise<void> => {
  const loaded = round ?? (await loadRound(roundPath));
  const stamped = Object.fromEntries(Object.entries(given).map(([id, a]) => [id, { ...a, timestamp: givenAt }]));
  await writeAnswersFile(answersPathOf(roundPath), answersFileOf(loaded, stamped, givenAt));
};
const answerApi = (roundPath: string, value = 'graphql', note = '', round?: Round) =>
  answer(roundPath, { 'API-1': { answer: value, note } }, round);

const env = (overrides: Partial<Io> = {}) => {
  const out: string[] = [];
  const err: string[] = [];
  const opened: string[] = [];
  const lockDir = mkdtempSync(join(tmpdir(), 'rb-lock-'));
  let fire: ((signal: Signal) => void) | undefined;
  const io: Io = {
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    assets: { boardDir: work, pageScript: null },
    openBrowser: (url) => void opened.push(url),
    lockDir,
    interrupt: (handler) => {
      fire = handler;
      return () => {
        fire = undefined;
      };
    },
    ...overrides
  };
  return {
    out,
    err,
    opened,
    lockDir,
    io,
    interrupt: (signal: Signal) => fire?.(signal),
    boardUrl: () => err.join('').match(/^Board: (\S+)/m)?.[1]
  };
};
type Env = ReturnType<typeof env>;

const until = async (condition: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 200; i += 1) {
    if (condition()) {
      return;
    }
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error(`Timed out waiting for ${what}`);
};

/** Starts `ask` and waits until it has printed its board address (so it is blocked, waiting). */
const start = async (argv: string[], e: Env = env()) => {
  const running = run(['ask', ...argv], e.io);
  await until(() => e.boardUrl() !== undefined, 'the board address on stderr');
  return { e, running, url: e.boardUrl() as string };
};

const isClosed = (url: string): Promise<boolean> =>
  fetch(url).then(
    () => false,
    () => true
  );
const locksIn = (dir: string): string[] => readdirSync(dir).filter((name) => name.endsWith('.lock'));
const parsed = (out: string[]) => JSON.parse(out.join('')) as Record<string, unknown>;

describe('deciboard ask', () => {
  it('R1: blocks until every item is answered, then exits 0 with the decisions and leaves no board and no lock', async () => {
    const roundPath = roundCopy(apiRound);
    const { e, running, url } = await start([roundPath]);
    let settled = false;
    void running.then(() => {
      settled = true;
    });
    await new Promise((done) => setTimeout(done, 300));
    expect(settled).toBe(false);
    expect(locksIn(e.lockDir)).toHaveLength(1);

    await answerApi(roundPath, 'graphql', 'because of mobile');
    const result = await running;

    expect(result.code).toBe(0);
    expect(result.host).toBeUndefined();
    expect(parsed(e.out)).toMatchObject({
      status: 'answered',
      url,
      roundId: 'api-style',
      answered: 1,
      total: 1,
      decisions: [{ item: 'API-1', answer: 'graphql', note: 'because of mobile' }]
    });
    expect(e.opened).toEqual([url]);
    expect(await isClosed(url)).toBe(true);
    expect(locksIn(e.lockDir)).toHaveLength(0);
  });

  it('R1b: every item chosen but not submitted keeps ask waiting; a changed choice before Submit is the one returned (#53)', async () => {
    const roundPath = roundCopy(apiRound);
    const { e, running } = await start([roundPath]);
    let settled = false;
    void running.then(() => {
      settled = true;
    });
    const round = await loadRound(roundPath);
    const draft = (value: string, submitted: boolean) =>
      writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, { 'API-1': { answer: value, note: '', timestamp: givenAt } }, givenAt, { submitted }));
    await draft('graphql', false);
    await new Promise((done) => setTimeout(done, 1500));
    expect(settled).toBe(false);
    await draft('rest', false);
    await new Promise((done) => setTimeout(done, 1000));
    expect(settled).toBe(false);
    await draft('rest', true);
    expect((await running).code).toBe(0);
    expect(parsed(e.out)).toMatchObject({ status: 'answered', decisions: [{ item: 'API-1', answer: 'rest' }] });
  }, 15_000);

  it('R1c: a draft that is complete but not submitted comes back on time-out as the partial decisions, exit 3 (#53)', async () => {
    const roundPath = roundCopy(apiRound);
    const e = env();
    const running = run(['ask', roundPath, '--timeout', '1s'], e.io);
    await until(() => e.boardUrl() !== undefined, 'the board address');
    const round = await loadRound(roundPath);
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, { 'API-1': { answer: 'graphql', note: '', timestamp: givenAt } }, givenAt, { submitted: false }));
    const result = await running;
    expect(result.code).toBe(3);
    expect(parsed(e.out)).toMatchObject({ status: 'timeout', decisions: [{ item: 'API-1', answer: 'graphql' }] });
  }, 15_000);

  it('R1d: what the board said about selectors that found nothing comes back in the result; a board that said nothing adds no field', async () => {
    const quiet = roundCopy(apiRound);
    const first = await start([quiet]);
    await answerApi(quiet);
    await first.running;
    expect(parsed(first.e.out)).not.toHaveProperty('unmatched');

    const roundPath = roundCopy(apiRound);
    const { e, running, url } = await start([roundPath]);
    const said = { checked: 3, unmatched: [{ item: 'API-1', option: 'rest', selector: '.btn-primary', kind: 'op' }] };
    const origin = new URL(url).origin;
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${url}probe`, { method: 'POST', headers: { 'content-type': 'application/json', origin, ...headers }, body: JSON.stringify(body) });
    expect((await post({ nonsense: true })).status).toBe(400);
    expect((await post(said, { origin: 'http://evil.example' })).status).toBe(403);
    expect((await post(said)).status).toBe(200);
    await answerApi(roundPath);
    expect((await running).code).toBe(0);
    expect(parsed(e.out)).toMatchObject({ status: 'answered', selectorsChecked: 3, unmatched: said.unmatched });
  }, 15_000);

  it('R1e: inserts that matched many elements come back as multiple; an older board that sends none adds no such field', async () => {
    const roundPath = roundCopy(apiRound);
    const { e, running, url } = await start([roundPath]);
    const multiple = [{ item: 'API-1', option: 'rest', selector: '.card', matched: 6 }];
    const post = (body: unknown) =>
      fetch(`${url}probe`, { method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(url).origin }, body: JSON.stringify(body) });
    expect((await post({ checked: 1, unmatched: [], multiple: [{ item: 'API-1', option: 'rest', selector: '.card', matched: 1 }] })).status).toBe(400);
    expect((await post({ checked: 1, unmatched: [], multiple })).status).toBe(200);
    await answerApi(roundPath);
    expect((await running).code).toBe(0);
    expect(parsed(e.out)).toMatchObject({ status: 'answered', selectorsChecked: 1, unmatched: [], multiple });
  }, 15_000); // plan-exempt — a small part of issue 15. living-docs-exempt — spec

  it('R2: stdout is exactly one JSON document, written at the end; stderr starts with the board address', async () => {
    const roundPath = roundCopy(apiRound);
    const { e, running } = await start([roundPath]);
    expect(e.out).toEqual([]);
    expect(e.err.join('').startsWith('Board: http://127.0.0.1:')).toBe(true);
    await answerApi(roundPath);
    await running;
    expect(e.out).toHaveLength(1);
    expect(() => JSON.parse(e.out.join(''))).not.toThrow();
    expect(e.out.join('').trim().startsWith('{')).toBe(true);
    expect(e.out.join('').trim().endsWith('}')).toBe(true);
  });

  it('R3: a note with new lines, quotes, </script> and Unicode comes back byte for byte', async () => {
    const note = 'line one\nline "two" </script><b>x</b>\ttab ñ Việt Nam 😀 \\ back';
    const roundPath = roundCopy(apiRound);
    const { e, running } = await start([roundPath]);
    await answerApi(roundPath, 'rest', note);
    await running;
    const decisions = parsed(e.out).decisions as { note: string }[];
    expect(decisions[0]?.note).toBe(note);
  });

  it('R4: a round that fails the schema exits 1 with nothing on stdout, a fix on stderr, and no board', async () => {
    const roundPath = join(work, 'bad.round.json');
    writeFileSync(
      roundPath,
      JSON.stringify({
        id: 'x',
        title: 't',
        how: 'h',
        noPreference: 'n',
        groups: [{ id: 'g', label: 'G', how: 'h' }],
        items: [{ id: 'I', group: 'nope' }]
      })
    );
    const e = env();
    const result = await run(['ask', roundPath], e.io);
    expect(result.code).toBe(1);
    expect(result.host).toBeUndefined();
    expect(e.out).toEqual([]);
    expect(e.err.join('')).toContain('fix:');
    expect(e.boardUrl()).toBeUndefined();
    expect(locksIn(e.lockDir)).toHaveLength(0);
  });

  it('R5: a missing file exits 1 and names the file', async () => {
    const e = env();
    const result = await run(['ask', join(work, 'nowhere.round.json')], e.io);
    expect(result.code).toBe(1);
    expect(e.out).toEqual([]);
    expect(e.err.join('')).toContain('nowhere.round.json');
  });

  it('R6: a round that is already answered exits 4 with nothing on stdout, no board, and says --reuse and --fresh', async () => {
    const roundPath = roundCopy(apiRound);
    await answerApi(roundPath, 'rest');
    const before = readFileSync(answersPathOf(roundPath), 'utf8');
    const e = env();
    const result = await run(['ask', roundPath], e.io);
    expect(result.code).toBe(4);
    expect(result.host).toBeUndefined();
    expect(e.out).toEqual([]);
    expect(e.boardUrl()).toBeUndefined();
    expect(e.err.join('')).toContain('--reuse');
    expect(e.err.join('')).toContain('--fresh');
    expect(readFileSync(answersPathOf(roundPath), 'utf8')).toBe(before);
    expect(locksIn(e.lockDir)).toHaveLength(0);
  });

  it('R7: --reuse returns the existing decisions with reused: true and starts no board', async () => {
    const roundPath = roundCopy(apiRound);
    await answerApi(roundPath, 'rest', 'old note');
    const e = env();
    const result = await run(['ask', roundPath, '--reuse'], e.io);
    expect(result.code).toBe(0);
    expect(result.host).toBeUndefined();
    expect(parsed(e.out)).toMatchObject({
      status: 'answered',
      reused: true,
      roundId: 'api-style',
      decisions: [{ item: 'API-1', answer: 'rest', note: 'old note' }]
    });
    expect(e.boardUrl()).toBeUndefined();
    expect(e.opened).toEqual([]);
  });

  it('R7c: --reuse over a round whose item changed since it was answered returns the decisions with the state of each answer and warns on stderr', async () => {
    const roundPath = roundCopy(apiRound);
    const before = await loadRound(roundPath);
    const fingerprints = Object.fromEntries(before.items.map((entry) => [entry.id, partHashesOf(entry)]));
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(before, { 'API-1': { answer: 'rest', note: '', timestamp: givenAt } }, givenAt, { fingerprints }));
    const edited = JSON.parse(readFileSync(roundPath, 'utf8'));
    edited.items[0].question = 'Which API style, and why?';
    writeFileSync(roundPath, JSON.stringify(edited));
    const e = env();
    const result = await run(['ask', roundPath, '--reuse'], e.io);
    expect(result.code).toBe(0);
    expect(parsed(e.out)).toMatchObject({ reused: true, url: null, answerStates: [{ item: 'API-1', state: 'changed', parts: ['question'] }] });
    expect(parsed(e.out).warning).toContain('1 of 1 answers were given before the item changed');
    expect(e.err.join('')).toContain('Warning: 1 of 1 answers were given before the item changed: API-1 (question)');
  });

  it('R7d: --reuse over an untouched round adds the states, all kept, and no warning', async () => {
    const roundPath = roundCopy(apiRound);
    await answerApi(roundPath, 'rest');
    const e = env();
    await run(['ask', roundPath, '--reuse'], e.io);
    expect(parsed(e.out)).toMatchObject({ reused: true, answerStates: [{ item: 'API-1', state: 'kept' }] });
    expect(parsed(e.out).warning).toBeUndefined();
    expect(e.err.join('')).not.toContain('answers were given before');
  });

  it('R7b: --reuse without a finished answers file just asks', async () => {
    const roundPath = roundCopy(apiRound);
    const { e, running } = await start([roundPath, '--reuse']);
    await answerApi(roundPath, 'rest');
    expect((await running).code).toBe(0);
    expect(parsed(e.out)).toMatchObject({ status: 'answered', decisions: [{ answer: 'rest' }] });
    expect(parsed(e.out).reused).toBeUndefined();
  });

  it('R8: --fresh keeps the old file under a UTC-stamped name and asks again', async () => {
    const roundPath = roundCopy(apiRound);
    await answerApi(roundPath, 'rest', 'old');
    const before = readFileSync(answersPathOf(roundPath), 'utf8');
    const { e, running } = await start([roundPath, '--fresh']);

    const archived = readdirSync(dirname(roundPath)).filter(
      (name) =>
        name.startsWith(`${basename(roundPath, '.json')}.answers.`) &&
        /\.answers\.\d{8}T\d{6}Z(-\d+)?\.json$/.test(name)
    );
    expect(archived).toHaveLength(1);
    expect(readFileSync(join(dirname(roundPath), archived[0] as string), 'utf8')).toBe(before);

    await answerApi(roundPath, 'graphql', 'new');
    expect((await running).code).toBe(0);
    expect(parsed(e.out)).toMatchObject({ decisions: [{ answer: 'graphql', note: 'new' }] });
  });

  it('R9: when time runs out it exits 3 with status timeout and the partial decisions, closes the board and frees the lock', async () => {
    const roundPath = roundCopy(manyRound);
    const e = env();
    const running = run(['ask', roundPath, '--timeout', '1s'], e.io);
    await until(() => e.boardUrl() !== undefined, 'the board address');
    const url = e.boardUrl() as string;
    await answer(roundPath, { 'A-1': { answer: 'newest', note: '' } });
    const result = await running;

    expect(result.code).toBe(3);
    expect(parsed(e.out)).toMatchObject({
      status: 'timeout',
      url,
      roundId: 'fx1',
      answered: 1,
      total: 4,
      decisions: [{ item: 'A-1', answer: 'newest' }]
    });
    expect(await isClosed(url)).toBe(true);
    expect(locksIn(e.lockDir)).toHaveLength(0);
  }, 15_000);

  it('R10: a browser that cannot be opened does not break the command', async () => {
    const roundPath = roundCopy(apiRound);
    const e = env({
      openBrowser: () => {
        throw new Error('no display');
      }
    });
    const { running } = await start([roundPath], e);
    await answerApi(roundPath);
    expect((await running).code).toBe(0);
  });

  it('R11: --no-open never calls the browser and still says the address on stderr', async () => {
    const roundPath = roundCopy(apiRound);
    const { e, running, url } = await start([roundPath, '--no-open']);
    expect(e.opened).toEqual([]);
    expect(e.err.join('')).toContain(url);
    await answerApi(roundPath);
    await running;
    expect(e.opened).toEqual([]);
  });

  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143]
  ] as const)('R12: %s stops the wait with exit %i, closes the board, frees the lock and keeps the answers file', async (signal, code) => {
    const roundPath = roundCopy(manyRound);
    await answer(roundPath, { 'A-1': { answer: 'newest', note: '' } });
    const { e, running, url } = await start([roundPath]);
    e.interrupt(signal);
    const result = await running;
    expect(result.code).toBe(code);
    expect(e.out).toEqual([]);
    expect(await isClosed(url)).toBe(true);
    expect(locksIn(e.lockDir)).toHaveLength(0);
    expect(readFileSync(answersPathOf(roundPath), 'utf8')).toContain('A-1');
  });

  it('R13: a round file broken while waiting does not crash the wait', async () => {
    const roundPath = roundCopy(apiRound);
    const round = await loadRound(roundPath);
    const { e, running } = await start([roundPath]);
    writeFileSync(roundPath, '{ this is not json');
    await new Promise((done) => setTimeout(done, 700));
    await answerApi(roundPath, 'graphql', '', round);
    expect((await running).code).toBe(0);
    expect(parsed(e.out)).toMatchObject({ decisions: [{ answer: 'graphql' }] });
  });

  it('R14: works with a relative path that has spaces and Vietnamese characters', async () => {
    const dir = join(work, 'thư mục có dấu cách');
    mkdirSync(dir, { recursive: true });
    const roundPath = roundCopy(apiRound, dir);
    const relativePath = relative(process.cwd(), roundPath);
    const { e, running } = await start([relativePath]);
    await answerApi(roundPath, 'rest');
    expect((await running).code).toBe(0);
    expect(parsed(e.out)).toMatchObject({ decisions: [{ answer: 'rest' }] });
  });

  it('R15: a second ask on the same round exits 5 and names the lock; the first keeps working', async () => {
    const roundPath = roundCopy(apiRound);
    const first = await start([roundPath]);
    const second = env({ lockDir: first.e.lockDir });
    const result = await run(['ask', roundPath], second.io);
    expect(result.code).toBe(5);
    expect(second.out).toEqual([]);
    expect(second.boardUrl()).toBeUndefined();
    expect(second.err.join('')).toContain(first.e.lockDir);

    await answerApi(roundPath, 'rest');
    expect((await first.running).code).toBe(0);
    expect(parsed(first.e.out)).toMatchObject({ decisions: [{ answer: 'rest' }] });
  });
});
