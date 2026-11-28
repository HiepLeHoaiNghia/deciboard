// @vitest-environment node
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { item, option, roundOf } from '../core/lint-test-rounds';
import type { Round } from '../core/round-types';

import { guardAnswered } from './answered-guard';
import { answersPathOf } from './answers-io';
import { startHost } from './server';

const at = '2026-11-10T09:00:00.000Z';
const original = roundOf([item('I-1'), item('I-2', { options: [option('a', 'A'), option('b', 'B'), option('c', 'C')] }), item('I-3')]);
const picks: Record<string, string> = { 'I-1': 'a', 'I-2': 'b', 'I-3': 'a' };

describe('a round presented again', () => {
  let dir: string;
  let roundPath: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-changes-'));
    roundPath = join(dir, 'r.round.json');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const start = (round: Round, now = at) => {
    writeFileSync(roundPath, JSON.stringify(round));
    return startHost({ roundPath, port: 0, assets: { boardDir: dir, pageScript: null }, now: () => now });
  };
  const answerAll = async (round: Round) => {
    const host = await start(round);
    try {
      await fetch(`${host.url}answers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ submit: true, answers: Object.fromEntries(Object.entries(picks).map(([id, value]) => [id, { answer: value, note: '', timestamp: at }])) })
      });
    } finally {
      await host.close();
    }
  };
  const file = () => JSON.parse(readFileSync(answersPathOf(roundPath), 'utf8')) as { status: string; lifecycle: string; answers: { item: string; answer: string }[]; changed?: { item: string; parts: string[] }[]; history?: { item: string; from: string; to: string | null }[]; fingerprints?: Record<string, unknown> };
  const present = async (round: Round, now = '2026-11-11T09:00:00.000Z') => {
    const host = await start(round, now);
    await host.close();
  };

  it('H3: one item with a new question: the other answers stay, only that item is marked, and the round is not answered until it is looked at again', async () => {
    await answerAll(original);
    expect(file().status).toBe('answered');
    expect(Object.keys(file().fingerprints ?? {}).sort()).toEqual(['I-1', 'I-2', 'I-3']);
    await present({ ...original, items: original.items.map((entry) => (entry.id === 'I-2' ? { ...entry, question: 'A sharper question?' } : entry)) });
    const after = file();
    expect(after.answers.map((entry) => [entry.item, entry.answer])).toEqual([['I-1', 'a'], ['I-2', 'b'], ['I-3', 'a']]);
    expect(after.changed).toEqual([{ item: 'I-2', parts: ['question'] }]);
    expect([after.status, after.lifecycle]).toEqual(['in-progress', 'reopened']);
    expect(after.history).toBeUndefined();
  });

  it('H3: the parts that changed are named: the options, the diagram, or several at once', async () => {
    await answerAll(original);
    await present({
      ...original,
      items: original.items.map((entry) => (entry.id === 'I-1' ? { ...entry, diagram: 'flow [LR]\nA -> B' } : entry.id === 'I-3' ? { ...entry, question: 'Changed?', options: [option('a', 'A!'), option('b', 'B')] } : entry))
    });
    expect(file().changed).toEqual([
      { item: 'I-1', parts: ['diagram'] },
      { item: 'I-3', parts: ['question', 'options'] }
    ]);
  });

  it('H3: a round presented again without any change leaves the file as it was', async () => {
    await answerAll(original);
    const before = readFileSync(answersPathOf(roundPath), 'utf8');
    await present(original);
    expect(readFileSync(answersPathOf(roundPath), 'utf8')).toBe(before);
  });

  it('H3: text that is not the question, the options or the diagram does not mark the item', async () => {
    await answerAll(original);
    await present({ ...original, items: original.items.map((entry) => (entry.id === 'I-1' ? { ...entry, why: 'A reason that was added', example: 'A new example.' } : entry)) });
    expect(file().changed).toBeUndefined();
    expect(file().status).toBe('answered');
  });

  it('H4: when the option that was chosen is gone, the answer goes too, the trail says so, and the item is marked', async () => {
    await answerAll(original);
    await present({ ...original, items: original.items.map((entry) => (entry.id === 'I-2' ? { ...entry, options: [option('a', 'A'), option('c', 'C')] } : entry)) });
    const after = file();
    expect(after.answers.map((entry) => entry.item)).toEqual(['I-1', 'I-3']);
    expect(after.history).toEqual([{ item: 'I-2', from: 'b', to: null, at: '2026-11-11T09:00:00.000Z' }]);
    expect(after.changed).toEqual([{ item: 'I-2', parts: ['options'] }]);
    expect(after.status).toBe('in-progress');
  });

  it('H5: the guard lets a changed round through, as a reopening, and still refuses one that did not change', async () => {
    await answerAll(original);
    writeFileSync(roundPath, JSON.stringify(original));
    expect((await guardAnswered(roundPath, original, {})).action).toBe('refuse');
    const changed = { ...original, items: original.items.map((entry) => (entry.id === 'I-1' ? { ...entry, question: 'Changed?' } : entry)) };
    expect((await guardAnswered(roundPath, changed, {})).action).toBe('proceed');
    const fresh = await guardAnswered(roundPath, changed, { fresh: true });
    expect(fresh.action === 'proceed' && typeof fresh.keptAs).toBe('string');
    expect(readdirSync(dir).filter((name) => name.includes('.answers.')).length).toBe(1);
  });
});
