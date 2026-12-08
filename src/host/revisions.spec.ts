// living-docs-exempt — spec only; docs/revision-requests.md is updated in the same change.
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, option, roundOf } from '../core/lint-test-rounds';

import { itemHashOf } from './item-hash';
import { applyRevisions } from './revisions';

const at = '2026-11-09T10:00:00.000Z';
const before = roundOf([item('I-1'), item('I-2')]);
const answers = { 'I-1': { answer: 'a', note: '', timestamp: at }, 'I-2': { answer: 'b', note: '', timestamp: at } };
const request = (id: string, hash: string) => ({ item: id, kind: 'revision' as const, reasons: ['Unclear wording'], note: '', timestamp: at, itemHash: hash });

describe('applyRevisions', () => {
  it('S3: a request whose item has changed is cleared, the item is marked revised and asked again (its old answer goes), and the other answers stay', () => {
    const file = answersFileOf(before, answers, at, { feedback: [request('I-1', itemHashOf(before.items[0]))] });
    expect(file.status).toBe('revision-requested');
    const after = roundOf([item('I-1', { question: 'A clearer question?' }), item('I-2')]);
    const result = applyRevisions(after, file);
    expect(result.changed).toBe(true);
    expect(result.file.feedback).toBeUndefined();
    expect(result.file.revised).toEqual(['I-1']);
    expect(result.file.answers.map((entry) => entry.item)).toEqual(['I-2']);
    expect(result.file.answers[0]).toEqual(file.answers[1]);
    expect(result.file.unanswered).toEqual(['I-1']);
    expect(result.file.status).toBe('in-progress');
  });

  it('S4: a request whose item has not changed is kept and nothing changes', () => {
    const file = answersFileOf(before, answers, at, { feedback: [request('I-1', itemHashOf(before.items[0]))] });
    const result = applyRevisions(before, file);
    expect(result.changed).toBe(false);
    expect(result.file).toEqual(file);
    expect(result.file.status).toBe('revision-requested');
  });

  it('S3: only the items that changed are cleared; the other request stays', () => {
    const file = answersFileOf(before, answers, at, { feedback: [request('I-1', itemHashOf(before.items[0])), request('I-2', itemHashOf(before.items[1]))] });
    const after = roundOf([item('I-1', { options: [option('a'), option('b', 'Renamed')] }), item('I-2')]);
    const result = applyRevisions(after, file);
    expect(result.file.feedback?.map((entry) => entry.item)).toEqual(['I-2']);
    expect(result.file.revised).toEqual(['I-1']);
    // The round is presented again: the person looks and presses the final button again, so the request that stays is a draft.
    expect(result.file.status).toBe('in-progress');
  });

  it('S3: a request with no hash (written by hand) is never treated as revised', () => {
    const { itemHash: _hash, ...bare } = request('I-1', 'x');
    const file = answersFileOf(before, answers, at, { feedback: [bare] });
    expect(applyRevisions(roundOf([item('I-1', { question: 'Changed?' }), item('I-2')]), file).changed).toBe(false);
  });

  it('S3: a revised mark that is already there is kept', () => {
    const file = answersFileOf(before, answers, at, { revised: ['I-2'] });
    expect(applyRevisions(before, file).file.revised).toEqual(['I-2']);
  });
});
