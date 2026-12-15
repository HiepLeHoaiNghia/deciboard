// living-docs-exempt — spec only; docs/round-quality.md describes the rule. plan-exempt — a small part of issue 15
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, option, roundOf } from './lint-test-rounds';
import { droppedTagsIn } from './ops-html';
import { lintRound } from './round-lint';
import type { Op } from './round-types';

const found = (...ops: Op[]) => lintRound(roundOf([item('UI-1', { kind: 'ui', target: '.btn', options: [option('a', 'A', { ops }), option('b')] })])).filter((finding) => finding.rule === 'dropped-html');

describe('droppedTagsIn', () => {
  it('H1: finds the elements the page removes, in any case, once each, in the order they appear; other elements are not named', () => {
    expect(droppedTagsIn('<div><STYLE>.a{}</STYLE><script>x()</script><style>b</style><span>ok</span></div>')).toEqual(['style', 'script']);
    expect(droppedTagsIn('< iframe src="x"></iframe><link rel="stylesheet" href="x">')).toEqual(['iframe', 'link']);
    expect(droppedTagsIn('<div class="promo">Free shipping</div><svg><path d="M0 0"/></svg>')).toEqual([]);
    expect(droppedTagsIn('plain text, a < b and c > d')).toEqual([]);
  });
});

describe('dropped-html', () => {
  it('H2: an insert or a replaceWith whose html has a style or a script is warned, naming the op and the elements', () => {
    const [finding] = found({ op: 'insert', selector: '.list', where: 'before', html: '<div class="promo">Free</div><style>.promo{color:red}</style>' });
    expect(finding).toMatchObject({ severity: 'warning', path: 'items[0].options[0].ops[0].html' });
    expect(finding.message).toContain('the insert has <style>');
    expect(finding.fix).toContain('addClass');
    const [replaced] = found({ op: 'replaceWith', selector: '.btn', html: '<script>go()</script><button>Go</button>' });
    expect(replaced.message).toContain('the replaceWith has <script>');
  });

  it('H3: every op with such html is a finding of its own, at its own place', () => {
    const findings = found(
      { op: 'insert', selector: '.a', where: 'append', html: '<style>x</style>' },
      { op: 'setText', selector: '.a', text: 'ok' },
      { op: 'replaceWith', selector: '.b', html: '<iframe src="/x"></iframe>' }
    );
    expect(findings.map((entry) => entry.path)).toEqual(['items[0].options[0].ops[0].html', 'items[0].options[0].ops[2].html']);
  });

  it('H4: html that only shows something, and a setText that mentions a tag as text, are not warned', () => {
    expect(found({ op: 'insert', selector: '.a', where: 'before', html: '<div class="promo">Free shipping</div>' })).toEqual([]);
    expect(found({ op: 'setText', selector: '.a', text: 'write <style> in your CSS' })).toEqual([]);
  });
});
