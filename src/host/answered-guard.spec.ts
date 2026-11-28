// @vitest-environment node
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { answersPathOf, writeAnswersFile } from './answers-io';
import { guardAnswered, refusalText } from './answered-guard';
import { loadRound } from './round-file';

const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');
const at = '2026-11-07T00:00:00.000Z';

describe('the answered guard', () => {
  let dir: string;
  let roundPath: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-guard-'));
    roundPath = join(dir, 'r.round.json');
    copyFileSync(apiRound, roundPath);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** The answers file as the board writes it when the person chose `value` for API-1. */
  const answered = async (value = 'rest') => {
    const round = await loadRound(roundPath);
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, { 'API-1': { answer: value, note: '', timestamp: at } }, at));
    return round;
  };

  it('G1: with no answers file there is nothing to guard', async () => {
    const round = await loadRound(roundPath);
    expect(await guardAnswered(roundPath, round, {})).toEqual({ action: 'proceed' });
  });

  it('G2: an answers file that is not complete is left alone', async () => {
    const round = await loadRound(roundPath);
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, {}, at));
    const before = readFileSync(answersPathOf(roundPath), 'utf8');
    expect(await guardAnswered(roundPath, round, {})).toEqual({ action: 'proceed' });
    expect(readFileSync(answersPathOf(roundPath), 'utf8')).toBe(before);
  });

  it('G3: an answered round is refused, and the refusal names the file', async () => {
    const round = await answered();
    expect(await guardAnswered(roundPath, round, {})).toEqual({ action: 'refuse', answersPath: answersPathOf(roundPath) });
  });

  it('G4: reuse hands back the saved decisions and touches nothing', async () => {
    const round = await answered('graphql');
    const before = readFileSync(answersPathOf(roundPath), 'utf8');
    const result = await guardAnswered(roundPath, round, { reuse: true });
    expect(result.action).toBe('reuse');
    expect(result.action === 'reuse' && result.answers.map((a) => `${a.item}=${a.answer}`)).toEqual(['API-1=graphql']);
    expect(readFileSync(answersPathOf(roundPath), 'utf8')).toBe(before);
  });

  it('G5: fresh keeps the old file under a time-stamped name, with its content, and lets the round be asked again; a taken name gets -2', async () => {
    const round = await answered('rest');
    const old = readFileSync(answersPathOf(roundPath), 'utf8');
    const first = await guardAnswered(roundPath, round, { fresh: true });
    expect(first.action).toBe('proceed');
    const keptAs = first.action === 'proceed' ? first.keptAs : undefined;
    expect(keptAs).toMatch(/\.answers\.\d{8}T\d{6}Z\.json$/);
    expect(readFileSync(keptAs as string, 'utf8')).toBe(old);
    expect(readdirSync(dir).filter((name) => name === 'r.round.answers.json')).toEqual([]);

    await answered('rest');
    const stem = (keptAs as string).replace(/\.json$/, '');
    writeFileSync(`${stem}-2.json`, 'taken');
    const second = await guardAnswered(roundPath, round, { fresh: true });
    const again = second.action === 'proceed' ? second.keptAs : undefined;
    expect(again).toBeDefined();
    expect(again).not.toBe(keptAs);
    expect(readFileSync(`${stem}-2.json`, 'utf8')).toBe('taken');
  });

  it('G6: reuse and fresh together are refused as an invalid request, and nothing is touched', async () => {
    const round = await answered();
    const before = readFileSync(answersPathOf(roundPath), 'utf8');
    const result = await guardAnswered(roundPath, round, { reuse: true, fresh: true });
    expect(result).toEqual({ action: 'invalid', message: expect.stringMatching(/reuse.*fresh|fresh.*reuse/i) });
    expect(readFileSync(answersPathOf(roundPath), 'utf8')).toBe(before);
  });

  it('G7: the file of another round, a file that is not JSON, and an answer that still has a problem are not "answered"', async () => {
    const round = await loadRound(roundPath);
    writeFileSync(answersPathOf(roundPath), JSON.stringify({ round: 'some-other-round', status: 'answered', answers: [{ item: 'API-1', answer: 'rest' }] }));
    expect((await guardAnswered(roundPath, round, {})).action).toBe('proceed');
    writeFileSync(answersPathOf(roundPath), 'not json');
    expect((await guardAnswered(roundPath, round, {})).action).toBe('proceed');

    const noted = join(dir, 'noted.round.json');
    writeFileSync(
      noted,
      JSON.stringify({
        id: 'noted',
        title: 'T',
        how: 'h',
        noPreference: 'none',
        groups: [{ id: 'g', label: 'G', how: 'h' }],
        items: [{ id: 'N-1', group: 'g', question: 'q?', where: 'w', example: 'e', onScreen: 's', options: [{ value: 'a', label: 'A', needsNote: true }, { value: 'b', label: 'B' }] }]
      })
    );
    const noteRound = await loadRound(noted);
    await writeAnswersFile(answersPathOf(noted), answersFileOf(noteRound, { 'N-1': { answer: 'a', note: '', timestamp: at } }, at));
    expect((await guardAnswered(noted, noteRound, {})).action).toBe('proceed');
  });

  it('G8: the refusal tells the agent to ask the person first, in plain words, and which argument to set afterwards', () => {
    const path = '/work/api.round.answers.json';
    const mcp = refusalText('mcp', path);
    const open = refusalText('open', path);
    for (const text of [mcp, open]) {
      expect(text).toContain(path);
      expect(text).toMatch(/ask the person/i);
      expect(text).toMatch(/keep the old answers/i);
      expect(text).toMatch(/ask again/i);
      expect(text).toMatch(/not deleted|kept/i);
      expect(text).toMatch(/if unsure/i);
    }
    expect(mcp).toContain('reuse: true');
    expect(mcp).toContain('fresh: true');
    expect(open).toContain('--reuse');
    expect(open).toContain('--fresh');
    expect(open).not.toContain('reuse: true');
  });
});
