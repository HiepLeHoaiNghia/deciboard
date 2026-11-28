// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { item, option } from '../core/lint-test-rounds';

import { partHashesOf } from './item-hash';

const base = item('I-1', { diagram: 'flow [LR]\nA -> B', options: [option('a', 'A', { diagram: 'flow [LR]\nX -> Y' }), option('b', 'B')] });
const differing = (changed: ReturnType<typeof item>) =>
  (Object.keys(partHashesOf(base)) as (keyof ReturnType<typeof partHashesOf>)[]).filter((part) => partHashesOf(changed)[part] !== partHashesOf(base)[part]);

describe('the parts of an item', () => {
  it('P1: the same item gives the same three hashes', () => {
    expect(partHashesOf(base)).toEqual(partHashesOf({ ...base }));
    expect(Object.keys(partHashesOf(base)).sort()).toEqual(['diagram', 'options', 'question']);
  });

  it('P1: a new question changes the question and nothing else', () => {
    expect(differing({ ...base, question: 'Another question?' })).toEqual(['question']);
  });

  it('P1: a label, a new option or a recommended mark changes the options and nothing else', () => {
    expect(differing({ ...base, options: [option('a', 'A!', { diagram: 'flow [LR]\nX -> Y' }), option('b', 'B')] })).toEqual(['options']);
    expect(differing({ ...base, options: [...base.options, option('c', 'C')] })).toEqual(['options']);
    expect(differing({ ...base, options: [option('a', 'A', { diagram: 'flow [LR]\nX -> Y', recommended: true }), option('b', 'B')] })).toEqual(['options']);
  });

  it('P1: the diagram of the item or of an option changes the diagram and nothing else', () => {
    expect(differing({ ...base, diagram: 'flow [LR]\nA -> C' })).toEqual(['diagram']);
    expect(differing({ ...base, options: [option('a', 'A', { diagram: 'flow [LR]\nX -> Z' }), option('b', 'B')] })).toEqual(['diagram']);
  });

  it('P1: text that is not part of the question, the options or the diagram changes none of them', () => {
    expect(differing({ ...base, why: 'A new reason', where: 'Somewhere else', example: 'Another example.' })).toEqual([]);
  });
});
