// living-docs-exempt — spec only; docs/page-device.md describes shoot. plan-exempt — issue 39
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, option, roundOf } from '../core/lint-test-rounds';

import { attachShots, planShots } from './shoot-plan';

const hide = [{ op: 'hide' as const, selector: '.x' }];

describe('planShots', () => {
  it('W1: one picture for each option that has ops, of ui items only, named ITEM--OPTION.png', () => {
    const round = roundOf([
      item('UI-1', { kind: 'ui', target: '.a', options: [option('a', 'A', { ops: hide }), option('b', 'B', { preview: { url: '/mock' } }), option('c', 'C', { ops: hide })] }),
      item('ARCH-1', { kind: 'architecture', options: [option('a', 'A', { ops: hide }), option('b')] })
    ]);
    expect(planShots(round).map((shot) => shot.file)).toEqual(['UI-1--a.png', 'UI-1--c.png']);
  });

  it('W2: a name with spaces or slashes is made safe, stays inside the folder, and two that would be the same get a number', () => {
    const round = roundOf([item('UI 1', { kind: 'ui', target: '.a', options: [option('a b', 'A', { ops: hide }), option('a-b', 'B', { ops: hide }), option('../../x', 'C', { ops: hide })] })]);
    const files = planShots(round).map((shot) => shot.file);
    expect(files).toEqual(['UI-1--a-b.png', 'UI-1--a-b-2.png', 'UI-1--x.png']);
    for (const file of files) expect(/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.png$/.test(file)).toBe(true);
  });

  it('W3: a round with no ui item that changes the page has nothing to shoot', () => {
    expect(planShots(roundOf([item('G-1')]))).toEqual([]);
  });
});

describe('attachShots', () => {
  const raw = {
    id: 'r',
    items: [
      { id: 'UI-1', options: [{ value: 'a', ops: [], preview: { url: '/mock' } }, { value: 'b' }] },
      { id: 'UI-2', options: [{ value: 'a' }] }
    ]
  };

  it('W4: sets preview.image of the options that have a picture, keeps the rest of an existing preview, and changes nothing else', () => {
    const out = attachShots(raw, [{ item: 'UI-1', option: 'a', file: 'UI-1--a.png' }]);
    expect(out.items?.[0].options?.[0]).toEqual({ value: 'a', ops: [], preview: { url: '/mock', image: '/__rb/shots/UI-1--a.png' } });
    expect(out.items?.[0].options?.[1]).toEqual({ value: 'b' });
    expect(out.items?.[1]).toEqual(raw.items[1]);
    expect(out.id).toBe('r');
    expect(raw.items[0].options[0].preview).toEqual({ url: '/mock' });
  });
});
