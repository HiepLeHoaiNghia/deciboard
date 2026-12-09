// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { item, option, roundOf } from './lint-test-rounds';
import { needsPage } from './round-live';

describe('the items a file cannot show whole', () => {
  it('B4: items that change or point at a page are named, because a file has no page to show', () => {
    const live = roundOf([item('I-1'), item('I-2', { options: [option('a', 'A', { ops: [{ op: 'hide', selector: '.x' }] })] }), item('I-3', { target: '.hero' })]);
    expect(needsPage(live)).toEqual(['I-2', 'I-3']);
    expect(needsPage(roundOf([item('I-1')]))).toEqual([]);
  });
});
