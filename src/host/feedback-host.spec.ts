// living-docs-exempt — spec only; docs/revision-requests.md is updated in the same change.
// @vitest-environment node
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { answersPathOf, readAnswersFile, writeAnswersFile } from './answers-io';
import { itemHashOf } from './item-hash';
import { loadRound } from './round-file';
import { type Host, startHost } from './server';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const at = '2026-11-09T10:00:00.000Z';

describe('the host and revision requests', () => {
  let dir: string;
  let roundPath: string;
  const hosts: Host[] = [];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-feedback-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
  });
  afterEach(async () => {
    await Promise.all(hosts.splice(0).map((host) => host.close()));
    rmSync(dir, { recursive: true, force: true });
  });

  const open = async () => {
    const host = await startHost({ roundPath, port: 0, assets: { boardDir: dir, pageScript: null }, cwd: dir });
    hosts.push(host);
    return host;
  };
  const post = (host: Host, body: unknown) =>
    fetch(`${host.url}answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: new URL(host.url).origin },
      body: JSON.stringify(body)
    });
  const diskFile = () => JSON.parse(readFileSync(answersPathOf(roundPath), 'utf8'));
  const ask = { item: 'API-1', kind: 'revision', reasons: ['Unclear wording'], note: 'say which database', timestamp: at };
  const answer = { 'API-1': { answer: 'rest', note: '', timestamp: at } };

  it('S1: a request stays a draft with the hash of the item as it is now; the final button makes it revision-requested, and the answer is kept', async () => {
    const round = await loadRound(roundPath);
    const host = await open();
    expect((await post(host, { answers: answer, feedback: [ask] })).status).toBe(200);
    expect(diskFile().status).toBe('in-progress');
    expect((await post(host, { answers: answer, feedback: [ask], submit: true })).status).toBe(200);
    const file = diskFile();
    expect(file.status).toBe('revision-requested');
    expect(file.feedback).toEqual([{ ...ask, itemHash: itemHashOf(round.items[0]) }]);
    expect(file.answers.map((entry: { item: string; answer: string }) => [entry.item, entry.answer])).toEqual([['API-1', 'rest']]);
    const served = (await (await fetch(`${host.url}answers`)).json()) as { status: string };
    expect(served.status).toBe('revision-requested');
  });

  it('S1b: a request can stand for an item with no answer, and it is sent at once (the other items need no answer)', async () => {
    const host = await open();
    await post(host, { answers: {}, feedback: [ask], submit: true });
    const file = diskFile();
    expect(file.status).toBe('revision-requested');
    expect(file.unanswered.length).toBeGreaterThan(0);
  });

  it('S1c: before it is sent, adding or taking back a request takes the Submit back', async () => {
    const host = await open();
    await post(host, { answers: answer, feedback: [], submit: true });
    expect(diskFile().status).toBe('answered');
    await post(host, { answers: answer, feedback: [ask] });
    expect(diskFile().status).toBe('in-progress');
  });

  it('S1d: once the requests are sent the file stands until the agent presents the round again: they cannot be taken back and the round cannot be confirmed', async () => {
    const host = await open();
    await post(host, { answers: {}, feedback: [ask], submit: true });
    expect(diskFile().status).toBe('revision-requested');
    await post(host, { answers: {}, feedback: [] });
    expect(diskFile().status).toBe('revision-requested');
    expect(diskFile().feedback).toHaveLength(1);
    await post(host, { answers: answer, feedback: [], submit: true });
    const file = diskFile();
    expect(file.status).toBe('revision-requested');
    expect(file.answers).toEqual([]);
  });

  it('S1e: "Undo send" opens a sent round again with its requests as drafts; it does nothing to a round that was not sent', async () => {
    const host = await open();
    await post(host, { answers: answer, feedback: [], submit: true });
    await post(host, { answers: answer, feedback: [], unsend: true });
    expect(diskFile().status).toBe('answered');
    await post(host, { answers: {}, feedback: [ask], submit: true });
    expect(diskFile().status).toBe('revision-requested');
    expect((await post(host, { answers: {}, feedback: [ask], unsend: true })).status).toBe(200);
    const file = diskFile();
    expect(file.status).toBe('in-progress');
    expect(file.submitted).toBe(false);
    expect(file.feedback).toHaveLength(1);
    await post(host, { answers: answer, feedback: [] });
    expect(diskFile().feedback ?? []).toHaveLength(0);
    await post(host, { answers: answer, feedback: [], submit: true });
    expect(diskFile().status).toBe('answered');
  });

  it('S2: a request for an item the round does not have, and a reason that is not one of the six, are dropped', async () => {
    const host = await open();
    await post(host, { answers: answer, feedback: [{ ...ask, reasons: ['Unclear wording', 'Because'] }, { ...ask, item: 'GHOST' }] });
    const file = diskFile();
    expect(file.feedback).toHaveLength(1);
    expect(file.feedback[0].reasons).toEqual(['Unclear wording']);
  });

  it('S5: a body with no feedback key keeps the requests that are in the file (an older board does not erase them)', async () => {
    const host = await open();
    await post(host, { answers: answer, feedback: [ask] });
    await post(host, { answers: { 'API-1': { answer: 'graphql', note: '', timestamp: at } } });
    const file = diskFile();
    expect(file.feedback).toHaveLength(1);
    expect(file.answers[0].answer).toBe('graphql');
  });

  it('S6: an empty feedback list clears the requests; the round is then a draft until the person submits again', async () => {
    const host = await open();
    await post(host, { answers: answer, feedback: [ask] });
    await post(host, { answers: answer, feedback: [] });
    const file = diskFile();
    expect(file.feedback).toBeUndefined();
    expect([file.status, file.submitted]).toEqual(['in-progress', false]);
    await post(host, { answers: answer, submit: true });
    expect(diskFile().status).toBe('answered');
  });

  it('S5: revised marks the board sends are written; with no revised key the file keeps its own', async () => {
    const host = await open();
    await post(host, { answers: answer, revised: ['API-1'] });
    expect(diskFile().revised).toEqual(['API-1']);
    await post(host, { answers: answer });
    expect(diskFile().revised).toEqual(['API-1']);
    await post(host, { answers: answer, revised: [] });
    expect(diskFile().revised).toBeUndefined();
  });

  it('S3: starting on a file whose request is for an item that has been revised clears it, marks the item and asks it again', async () => {
    const before = await loadRound(roundPath);
    await writeAnswersFile(
      answersPathOf(roundPath),
      answersFileOf(before, answer, at, { feedback: [{ ...ask, kind: 'revision', itemHash: itemHashOf(before.items[0]) }] })
    );
    const changed = JSON.parse(readFileSync(roundPath, 'utf8'));
    changed.items[0].question = 'Which API style should the public service expose, and why?';
    writeFileSync(roundPath, JSON.stringify(changed));
    await open();
    const file = diskFile();
    expect(file.feedback).toBeUndefined();
    expect(file.revised).toEqual(['API-1']);
    expect(file.answers).toEqual([]);
    expect(file.status).toBe('in-progress');
  });

  it('S4: starting on a file whose request is for an item that has not changed leaves the file exactly as it was', async () => {
    const before = await loadRound(roundPath);
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(before, answer, at, { feedback: [{ ...ask, kind: 'revision', itemHash: itemHashOf(before.items[0]) }] }));
    const bytes = readFileSync(answersPathOf(roundPath), 'utf8');
    await open();
    expect(readFileSync(answersPathOf(roundPath), 'utf8')).toBe(bytes);
  });

  it('F4: reading a file with a broken feedback entry drops that entry and keeps the rest', async () => {
    const round = await loadRound(roundPath);
    const good = answersFileOf(round, answer, at, { feedback: [{ ...ask, kind: 'revision', itemHash: 'h' }] });
    writeFileSync(answersPathOf(roundPath), JSON.stringify({ ...good, feedback: [...(good.feedback ?? []), 'junk', { item: 7 }] }));
    const read = await readAnswersFile(answersPathOf(roundPath), round);
    expect(read.feedback?.map((entry) => entry.item)).toEqual(['API-1']);
    expect(read.answers).toHaveLength(1);
  });
});
