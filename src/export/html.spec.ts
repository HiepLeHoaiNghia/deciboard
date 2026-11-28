// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { fixtureAnswers, fixtureComplete, fixtureRound } from './fixtures';
import { renderHtml } from './html';
import { buildRecord } from './record';

const html = (over: Partial<Parameters<typeof buildRecord>[0]> = {}) =>
  renderHtml(buildRecord({ round: fixtureRound, answers: fixtureAnswers, status: 'in-progress', ...over }));

describe('the HTML record', () => {
  it('H1: it is a whole document with a language, a title and every item', () => {
    const text = html();
    expect(text.startsWith('<!doctype html>')).toBe(true);
    expect(text).toContain('<html lang="en">');
    expect(text).toContain('<title>Pick the platform</title>');
    for (const id of ['Q-1', 'Q-2', 'Q-3']) expect(text, id).toContain(id);
    expect(text).toContain('Retries must survive a restart.');
    expect(text).toContain('Ops already runs the pager');
  });

  it('H1: the header, the Incomplete banner, the chosen and the recommended option are in it, in words', () => {
    const text = html();
    for (const part of ['acme', 'feat/login', 'claude', 'GH-12', '2026-11-09T10:00:00.000Z', 'in-progress']) expect(text, part).toContain(part);
    expect(text).toMatch(/Incomplete/);
    expect(text.match(/\(chosen\)/g)).toHaveLength(2);
    expect(text.match(/\(recommended\)/g)).toHaveLength(1);
    expect(html({ answers: fixtureComplete, status: 'answered' })).not.toContain('Incomplete');
  });

  it('H1: an item with a diagram has it inline as an svg; an item without one has none', () => {
    const text = html();
    expect(text).toContain('<svg');
    expect(text).toContain('SQS');
    expect(text.match(/<svg/g)?.length).toBe(1);
  });

  it('H1: a section export holds only that section', () => {
    const text = html({ section: 'app' });
    expect(text).toContain('Q-3');
    expect(text).not.toContain('Q-1');
    expect(text).not.toContain('Q-2');
  });

  it('H2: it asks the network for nothing and has nothing that runs: no fetch, no XMLHttpRequest, no script, no external address, no event handler', () => {
    for (const text of [html(), html({ answers: fixtureComplete, status: 'answered' }), html({ section: 'infra' })]) {
      for (const bad of [/fetch\s*\(/i, /XMLHttpRequest/i, /<script/i, /<link/i, /<iframe/i, /<object/i, /<embed/i, /<form/i, /@import/i, /url\((?!#)/i, /https?:\/\//i, /\son[a-z]+\s*=/i, /javascript:/i, /\ssrc\s*=/i]) {
        expect(text, String(bad)).not.toMatch(bad);
      }
    }
  });

  it('H3: a label with a script tag and a double quote is text, in the content and in an attribute', () => {
    const text = html();
    expect(text).not.toContain('<script>');
    expect(text).toContain('Stateless &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; tokens');
    const nasty = { ...fixtureRound, title: 'A "title" <b>bold</b>', items: fixtureRound.items.map((item) => (item.id === 'Q-3' ? { ...item, question: 'Q <img src=x onerror=alert(1)>' } : item)) };
    const out = html({ round: nasty });
    expect(out).toContain('<title>A &quot;title&quot; &lt;b&gt;bold&lt;/b&gt;</title>');
    expect(out).not.toContain('<img');
    expect(out).toContain('Q &lt;img src=x onerror=alert(1)&gt;');
  });

  it('H3: a note with markup is text too', () => {
    const out = html({ answers: { ...fixtureAnswers, 'Q-1': { answer: 'sqs', note: '</p><script>steal()</script>', timestamp: '2026-11-10T09:00:00.000Z' } } });
    expect(out).not.toContain('<script');
    expect(out).toContain('&lt;/p&gt;&lt;script&gt;steal()&lt;/script&gt;');
  });

  it('H4: a diagram that cannot be drawn is said in a line with its source, and the rest of the record is whole', () => {
    const broken = { ...fixtureRound, items: fixtureRound.items.map((item) => (item.id === 'Q-2' ? { ...item, diagram: 'flow [LR]\n# no nodes' } : item)) };
    const out = html({ round: broken });
    expect(out).toContain('could not be drawn');
    expect(out).toContain('# no nodes');
    expect(out).toContain('Q-3');
    expect(out.trimEnd().endsWith('</html>')).toBe(true);
  });

  it('H1: the words of the document follow the language of the round', () => {
    const out = html({ round: { ...fixtureRound, language: 'vi' } });
    expect(out).toContain('<html lang="vi">');
    expect(out).not.toContain('(chosen)');
  });

  it('G2: the record of the fixed round is the golden file', async () => {
    await expect(html()).toMatchFileSnapshot('./fixtures/record.golden.html');
    await expect(html({ section: 'infra', answers: fixtureComplete, status: 'answered' })).toMatchFileSnapshot('./fixtures/section.golden.html');
  });
});
