// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, option, roundOf } from '../../core/lint-test-rounds';

import { copyTextFor } from './copy-text';

const subject = item('I-7', { question: 'Where should the team live?', options: [option('repo', 'One repo'), option('many', 'Many repos')] });
const round = { ...roundOf([subject]), id: 'r9', title: 'Team layout' };
const paths = { round: '/work/team.round.json', answers: '/work/team.round.answers.json' };

describe('copyTextFor', () => {
  it('P1: names the round, the answers file, the item and its question, the answer, the reasons and the note, and tells the agent to revise only that item', () => {
    const text = copyTextFor({
      round,
      item: subject,
      answer: { answer: 'many', note: '', timestamp: 't' },
      reasons: ['Unclear wording', 'Diagram not understandable'],
      note: 'show how repos relate',
      paths
    });
    for (const part of [
      'r9',
      'Team layout',
      paths.answers,
      'I-7',
      'Where should the team live?',
      'Many repos',
      'Unclear wording',
      'Diagram not understandable',
      'show how repos relate',
      'Revise ONLY item I-7',
      'Keep every other item and every item id unchanged',
      paths.round,
      'deciboard ask',
      'language of the round'
    ]) {
      expect(text, part).toContain(part);
    }
  });

  it('P2: with no answer, no reason and no note it still has every other part, and says so plainly', () => {
    const text = copyTextFor({ round, item: subject, answer: undefined, reasons: [], note: '', paths });
    expect(text).toContain('No answer yet');
    expect(text).toContain('No reason selected');
    expect(text).toContain('Revise ONLY item I-7');
    expect(text).toContain(paths.answers);
  });

  it('P1: the answer is shown by its label, and "no preference" as the round words it', () => {
    const none = copyTextFor({ round, item: subject, answer: { answer: 'none', note: '', timestamp: 't' }, reasons: [], note: '', paths });
    expect(none).toContain(round.noPreference);
  });
});
