// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { fixtureAnswers, fixtureComplete, fixtureRound } from './fixtures';
import { renderMarkdown } from './markdown';
import { buildRecord } from './record';

const md = (over: Partial<Parameters<typeof buildRecord>[0]> = {}) =>
  renderMarkdown(buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress', ...over }));
const line = (text: string, part: string) => text.split('\n').find((entry) => entry.includes(part)) ?? '';

describe('the Markdown record', () => {
  it('M1: it starts with the title and the header of the round', () => {
    const text = md();
    expect(text.startsWith('# Pick the platform\n')).toBe(true);
    for (const part of ['Project: acme', 'Branch: feat/login', 'Agent: claude', 'Ticket: GH-12', 'Created: 2026-11-09T10:00:00.000Z', 'Status: in-progress']) {
      expect(text, part).toContain(part);
    }
  });

  it('M1: a round that is not finished carries an Incomplete banner that says what is missing; a finished one does not', () => {
    expect(md()).toMatch(/> \*\*Incomplete\*\*.*2 of 3 answered.*Q-3/);
    expect(md({ answers: fixtureComplete, status: 'answered' })).not.toContain('Incomplete');
  });

  it('M1: every item has its question, reason, every option, the note and the time', () => {
    const text = md();
    expect(text).toContain('### Q-1 · Which queue carries the retries?');
    expect(text).toContain('Why: Retries must survive a restart.');
    expect(text).toContain('Note: Ops already runs the pager');
    expect(text).toContain('Answered: 2026-11-10T09:00:00.000Z');
    expect(text).toContain('Kafka cluster');
    expect(text).toContain('Amazon SQS');
  });

  it('M1: the chosen option and the recommended one are marked with words, not with a colour or a symbol alone', () => {
    const text = md();
    expect(line(text, 'Amazon SQS')).toContain('(chosen)');
    expect(line(text, 'Amazon SQS')).not.toContain('(recommended)');
    expect(line(text, 'Kafka cluster')).toContain('(recommended)');
    expect(line(text, 'Kafka cluster')).not.toContain('(chosen)');
  });

  it('M1: an item that is not answered says so and is listed in the banner; its options are still there', () => {
    const text = md();
    expect(text).toContain('### Q-3 · Name the module?');
    expect(text).toContain('Not answered');
    expect(text).toContain('Xylophone');
  });

  it('M1: the diagram is a fenced block with its source', () => {
    const text = md();
    expect(text).toMatch(/```deciboard-diagram\nflow \[LR\]\nApp -> SQS: send\nSQS -> Worker: poll\n```/);
  });

  it('M1: the sections of the round are named, and a section export holds only its items', () => {
    const all = md();
    expect(all).toContain('Infrastructure');
    expect(all).toContain('Application');
    const section = md({ section: 'app' });
    expect(section).toContain('### Q-3');
    expect(section).not.toContain('### Q-1');
    expect(section).not.toContain('### Q-2');
    expect(section).toContain('Section: Application');
  });

  it('M2: a label with a script tag becomes text: no raw tag is left, and the quote and the words stay', () => {
    const text = md();
    expect(text).not.toContain('<script>');
    expect(text).not.toContain('</script>');
    expect(line(text, 'Stateless')).toContain('&lt;script&gt;alert("x")&lt;/script&gt;');
  });

  it('M2: characters that mean something in Markdown are escaped, so a note cannot make a list, a link or emphasis', () => {
    const text = md();
    expect(text).toContain('Note: Needs "care" with \\*stars\\* and \\_underscores\\_');
    const sneaky = { ...fixtureAnswers, 'Q-1': { answer: 'sqs', note: '[click](http://x.test)\n# heading', timestamp: '2026-11-10T09:00:00.000Z' } };
    const out = md({ answers: sneaky });
    expect(out).not.toContain('[click](');
    expect(out.split('\n').some((entry) => /^# heading/.test(entry))).toBe(false);
    expect(out).toContain('\\[click\\]');
  });

  it('M2: a label of several lines is one line; a note of several lines is a quotation, so it stays one block', () => {
    const round = { ...fixtureRound, items: fixtureRound.items.map((item) => (item.id === 'Q-3' ? { ...item, question: 'Name\nthe module?' } : item)) };
    const out = md({ round, answers: { ...fixtureAnswers, 'Q-1': { answer: 'sqs', note: 'first\nsecond', timestamp: '2026-11-10T09:00:00.000Z' } } });
    expect(out).toContain('### Q-3 · Name the module?');
    expect(out).toMatch(/Note:\n> first\n> second/);
  });

  it('M2: the fence is longer than any run of backticks in the diagram, so the diagram cannot end it early', () => {
    const round = { ...fixtureRound, items: fixtureRound.items.map((item) => (item.id === 'Q-2' ? { ...item, diagram: 'flow [LR]\nA -> B: ```code```' } : item)) };
    const out = md({ round });
    expect(out).toMatch(/````deciboard-diagram\nflow \[LR\]\nA -> B: ```code```\n````/);
  });

  it('G1: the record of the fixed round is the golden file', async () => {
    await expect(md()).toMatchFileSnapshot('./fixtures/record.golden.md');
    await expect(md({ section: 'infra', answers: fixtureComplete, status: 'answered' })).toMatchFileSnapshot('./fixtures/section.golden.md');
  });
});
