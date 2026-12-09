// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../core/lint-test-rounds';

import { standaloneHtml } from './standalone-html';

const hostile = '</script><script>alert(1)</script><!-- \u2028';
const round = roundOf([item('I-1', { question: `Which? ${hostile}` })]);
const board = { js: `const s = "</script><!-- x";`, css: '.a{color:red}' };
const dataOf = (html: string) => /<script id="rb-standalone" type="application\/json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

describe('the one-file page', () => {
  it('B1: the round reads back exactly from the page, even when its text holds script and comment closers', () => {
    const html = standaloneHtml(round, board);
    const data = dataOf(html);
    expect(data).not.toMatch(/<\/?script|<!--/i);
    expect(JSON.parse(data)).toEqual({ round });
  });

  it('B2: the board code and styles are inline, closers inside the code cannot end the script, and nothing is loaded from outside', () => {
    const html = standaloneHtml(round, board);
    expect(html.split('<script type="module">')[1].split('</script>')[0]).toBe('const s = "<\\/script><\\!-- x";');
    expect(html).toContain('<style>.a{color:red}</style>');
    expect(html).not.toMatch(/\b(src|href)="/);
    expect(html.match(/<\/script>/g)).toHaveLength(2);
  });

  it('B3: styles that could end their own element are refused, not written', () => {
    expect(() => standaloneHtml(round, { js: '', css: 'a{}</style><script>x</script>' })).toThrow(/<\/style/);
  });
});
