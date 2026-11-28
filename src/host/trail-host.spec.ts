// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, roundOf } from '../core/lint-test-rounds';

import { answersPathOf, writeAnswersFile } from './answers-io';
import { startHost } from './server';

const round = roundOf([item('I-1'), item('I-2')]);

describe('the host and the audit trail', () => {
  let dir: string;
  let roundPath: string;
  let clock: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-trail-host-'));
    roundPath = join(dir, 'r.round.json');
    writeFileSync(roundPath, JSON.stringify(round));
    clock = '2026-11-10T09:00:00.000Z';
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const open = () => startHost({ roundPath, port: 0, assets: { boardDir: dir, pageScript: null }, now: () => clock });
  const post = async (url: string, answers: Record<string, string>, extra: Record<string, unknown> = {}) =>
    (await (
      await fetch(`${url}answers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answers: Object.fromEntries(Object.entries(answers).map(([id, value]) => [id, { answer: value, note: '', timestamp: clock }])), ...extra })
      })
    ).json()) as Record<string, unknown> & { history?: unknown[]; lifecycle?: string; status?: string; changed?: unknown[] };
  const onDisk = () => JSON.parse(readFileSync(answersPathOf(roundPath), 'utf8')) as Record<string, unknown> & { history?: unknown[]; lifecycle?: string; status?: string; changed?: unknown[] };

  it('H1: changing an answer writes exactly one entry, with the server time; the same answers again write none; the trail stays', async () => {
    const host = await open();
    try {
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'b' })).history).toBeUndefined();
      clock = '2026-11-10T10:00:00.000Z';
      expect((await post(host.url, { 'I-1': 'b', 'I-2': 'b' })).history).toEqual([{ item: 'I-1', from: 'a', to: 'b', at: '2026-11-10T10:00:00.000Z' }]);
      clock = '2026-11-10T10:30:00.000Z';
      expect((await post(host.url, { 'I-1': 'b', 'I-2': 'b' })).history).toHaveLength(1);
      clock = '2026-11-10T11:00:00.000Z';
      await post(host.url, { 'I-1': 'a', 'I-2': 'b' });
      expect(onDisk().history).toEqual([
        { item: 'I-1', from: 'a', to: 'b', at: '2026-11-10T10:00:00.000Z' },
        { item: 'I-1', from: 'b', to: 'a', at: '2026-11-10T11:00:00.000Z' }
      ]);
    } finally {
      await host.close();
    }
  });

  it('H1: the trail survives a board that sends nothing about it, and a board cannot write one', async () => {
    const host = await open();
    try {
      await post(host.url, { 'I-1': 'a', 'I-2': 'b' });
      await post(host.url, { 'I-1': 'b', 'I-2': 'b' }, { history: [{ item: 'I-1', from: 'zzz', to: 'yyy', at: 'never' }] });
      await post(host.url, { 'I-1': 'b', 'I-2': 'a' });
      expect(onDisk().history).toEqual([
        { item: 'I-1', from: 'a', to: 'b', at: clock },
        { item: 'I-2', from: 'b', to: 'a', at: clock }
      ]);
    } finally {
      await host.close();
    }
  });

  it('H2: the round is open, answered, reopened when an answer is taken away, and answered again', async () => {
    const host = await open();
    try {
      expect((await post(host.url, { 'I-1': 'a' })).lifecycle).toBe('open');
      // every item chosen is still a draft until Submit (#53)
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'b' })).lifecycle).toBe('open');
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'b' }, { submit: true })).lifecycle).toBe('answered');
      const reopened = await post(host.url, { 'I-1': 'a' });
      expect([reopened.lifecycle, reopened.status]).toEqual(['reopened', 'in-progress']);
      expect(reopened.history).toEqual([{ item: 'I-2', from: 'b', to: null, at: clock }]);
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'a' })).lifecycle).toBe('reopened');
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'a' }, { submit: true })).lifecycle).toBe('answered');
    } finally {
      await host.close();
    }
  });

  it('H6: the board can take a changed mark away, and cannot put one there', async () => {
    const both = { 'I-1': { answer: 'a', note: '', timestamp: clock }, 'I-2': { answer: 'b', note: '', timestamp: clock } };
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, both, clock, { changed: [{ item: 'I-1', parts: ['question'] }], lifecycle: 'reopened' }));
    const host = await open();
    try {
      expect(onDisk().status).toBe('in-progress');
      // a save that says nothing about the marks keeps them
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'b' })).changed).toEqual([{ item: 'I-1', parts: ['question'] }]);
      // a save that names a mark the file does not have adds nothing
      expect((await post(host.url, { 'I-1': 'a', 'I-2': 'b' }, { changed: [{ item: 'I-1', parts: ['question'] }, { item: 'I-2', parts: ['options'] }] })).changed).toEqual([{ item: 'I-1', parts: ['question'] }]);
      // a save without the mark takes it away: the round is complete again, and a draft until the person submits
      const kept = await post(host.url, { 'I-1': 'a', 'I-2': 'b' }, { changed: [] });
      expect(kept.changed).toBeUndefined();
      expect([kept.status, kept.lifecycle]).toEqual(['in-progress', 'reopened']);
      const submitted = await post(host.url, { 'I-1': 'a', 'I-2': 'b' }, { submit: true });
      expect([submitted.status, submitted.lifecycle]).toEqual(['answered', 'answered']);
    } finally {
      await host.close();
    }
  });
});
