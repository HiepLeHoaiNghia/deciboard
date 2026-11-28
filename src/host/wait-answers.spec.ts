import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { writeAnswersFile } from './answers-io';
import { loadRound } from './round-file';
import { waitForOutcome } from './wait-answers';

const fixture = resolve(process.cwd(), 'e2e/fixtures/api-style.round.json');
const at = '2026-11-07T00:00:00.000Z';

describe('waitForOutcome', () => {
  let work: string;
  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), 'deci-wait-'));
  });
  afterEach(() => {
    rmSync(work, { recursive: true, force: true });
  });

  it('W1: returns the decisions once every item is answered, and not before', async () => {
    const round = await loadRound(fixture);
    const answersPath = join(work, 'r.answers.json');
    let settled = false;
    const waiting = waitForOutcome({ answersPath, round, intervalMs: 20 }).then((outcome) => {
      settled = true;
      return outcome;
    });

    await new Promise((done) => setTimeout(done, 100));
    expect(settled).toBe(false);

    const given = { 'API-1': { answer: 'rest', note: '', timestamp: at } };
    await writeAnswersFile(answersPath, answersFileOf(round, given, at));

    const outcome = await waiting;
    expect(outcome.status).toBe('answered');
    expect(outcome.answers.map((a) => [a.item, a.answer])).toEqual([['API-1', 'rest']]);
    expect(outcome.feedback).toEqual([]);
  });

  it('W2: returns revision-requested with the requests as soon as the file has one, even when every item is answered', async () => {
    const round = await loadRound(fixture);
    const answersPath = join(work, 'r.answers.json');
    const waiting = waitForOutcome({ answersPath, round, intervalMs: 20 });
    const given = { 'API-1': { answer: 'rest', note: '', timestamp: at } };
    const request = { item: 'API-1', kind: 'revision' as const, reasons: ['Unclear wording'], note: 'say which database', timestamp: at, itemHash: 'h' };
    await new Promise((done) => setTimeout(done, 60));
    await writeAnswersFile(answersPath, answersFileOf(round, given, at, { feedback: [request] }));
    const outcome = await waiting;
    expect(outcome.status).toBe('revision-requested');
    expect(outcome.feedback).toEqual([request]);
    expect(outcome.answers.map((a) => a.item)).toEqual(['API-1']);
  });

  it('keeps waiting while an answer file belongs to another round', async () => {
    const round = await loadRound(fixture);
    const answersPath = join(work, 'r.answers.json');
    const other = { ...round, id: 'some-other-round' };
    const given = { 'API-1': { answer: 'rest', note: '', timestamp: at } };
    await writeAnswersFile(answersPath, answersFileOf(other, given, at));

    let settled = false;
    void waitForOutcome({ answersPath, round, intervalMs: 20 }).then(() => {
      settled = true;
    });
    await new Promise((done) => setTimeout(done, 150));
    expect(settled).toBe(false);
  });

  it('stops waiting when asked to', async () => {
    const round = await loadRound(fixture);
    const controller = new AbortController();
    const waiting = waitForOutcome({ answersPath: join(work, 'none.json'), round, intervalMs: 20, signal: controller.signal });
    controller.abort();
    await expect(waiting).rejects.toThrow(/stopped/i);
  });
});
