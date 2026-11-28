// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { rounds } from '../../core/fixtures/rounds';
import type { Round } from '../../core/round-types';
import { copyTextFor } from '../item-actions/copy-text';
import { loadedFrom } from '../load-file';
import { problemLine, sectionsOf } from '../sections';
import { createSaver } from '../sync';

import { en } from './messages-en';
import { vi as vietnamese } from './messages-vi';

const round = rounds[0] as Round;
const first = round.items[0];

describe('the words made outside the components', () => {
  it('M4: the sections say how many are answered, and what the export waits for, in the language asked', () => {
    const english = sectionsOf(round, {}, en);
    const viet = sectionsOf(round, {}, vietnamese);
    const group = round.groups[0];
    const total = round.items.filter((entry) => entry.group === group.id).length;
    expect(english[0].count).toBe(en.sectionCount(0, total));
    expect(viet[0].count).toBe(vietnamese.sectionCount(0, total));
    expect(english.at(-1)?.label).toBe(en.exportLabel);
    expect(viet.at(-1)?.label).toBe(vietnamese.exportLabel);
    expect(viet.at(-1)?.count).toBe(vietnamese.exportUnanswered(round.items.length));
    expect(sectionsOf(round, {})[0].count).toBe(english[0].count);
  });

  it('M4: the line about a blocked export names the items in the language asked', () => {
    const problems = [
      { kind: 'conflict' as const, items: ['A', 'B'], message: 'x' },
      { kind: 'note' as const, items: ['C'], message: 'y' }
    ];
    expect(problemLine(problems, vietnamese)).toBe(vietnamese.exportBlocked(`${vietnamese.conflictPart('A', 'B')}; ${vietnamese.noteMissingPart('C')}`));
    expect(problemLine(problems)).toBe(en.exportBlocked(`${en.conflictPart('A', 'B')}; ${en.noteMissingPart('C')}`));
    expect(problemLine([], vietnamese)).toBeNull();
  });

  it('M4: loading a file of answers explains itself in the language asked', () => {
    const bad = loadedFrom(round, '{', 'a.json', vietnamese);
    expect(bad).toEqual({ ok: false, message: vietnamese.loadNotJson('a.json') });
    expect(loadedFrom(round, '{', 'a.json')).toEqual({ ok: false, message: en.loadNotJson('a.json') });
    const other = loadedFrom(round, JSON.stringify({ round: 'zzz' }), 'a.json', vietnamese);
    expect(other.message).toBe(vietnamese.loadOtherRound('a.json', 'zzz', round.id));
    const entry = { round: round.id, item: first.id, answer: first.options[0].value, label: '', note: '', timestamp: '2026-11-10T00:00:00.000Z' };
    const good = loadedFrom(round, JSON.stringify({ round: round.id, status: 'in-progress', updatedAt: null, answers: [entry], unanswered: [], problems: [] }), 'a.json', vietnamese);
    expect(good.message).toBe(vietnamese.loaded(1, 'a.json'));
  });

  it('M4: the saver reports saving, saved and failed in the language asked', async () => {
    const seen: { state: string; text: string }[] = [];
    const saver = createSaver(async () => undefined, (status) => seen.push(status), 'x.answers.json', vietnamese);
    saver.save({});
    await saver.idle();
    expect(seen.map((status) => status.text)).toEqual([vietnamese.saving, vietnamese.savedTo('x.answers.json')]);
    const failed: string[] = [];
    const bad = createSaver(vi.fn().mockRejectedValue(new Error('disk full')), (status) => failed.push(status.text), 'x', vietnamese);
    bad.save({});
    await bad.idle();
    expect(failed.at(-1)).toBe(vietnamese.notSaved('disk full'));
  });

  it('C1: the prompt for the agent is written in the language asked, and keeps the paths, the ids and the command in English', () => {
    const input = {
      round,
      item: first,
      answer: { answer: first.options[0].value, note: '' },
      reasons: ['Unclear wording'],
      note: 'giải thích thêm',
      paths: { round: '/tmp/r.round.json', answers: '/tmp/r.answers.json' }
    };
    const text = copyTextFor({ ...input, m: vietnamese });
    expect(text).toContain(vietnamese.copyTitle(first.id));
    expect(text).not.toContain(en.copyTitle(first.id));
    expect(text).toContain('/tmp/r.round.json');
    expect(text).toContain('/tmp/r.answers.json');
    expect(text).toContain(`\`${first.id}\``);
    expect(text).toContain('deciboard ask /tmp/r.round.json');
    expect(text).toContain('Unclear wording');
    expect(copyTextFor(input)).toContain(en.copyTitle(first.id));
  });
});
