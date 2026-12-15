// living-docs-exempt — spec only; docs/round-quality.md describes the field. plan-exempt — a small part of issue 15
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { item, roundOf } from '../../core/lint-test-rounds';
import type { Item, Round } from '../../core/round-types';

import { ItemCard } from './index';

const card = (round: Round, subject: Item) =>
  render(
    <ItemCard round={round} item={subject} answer={undefined} highlighted={false} shown={false} conflictsWith={[]} missed={[]} notFound={false} onShow={vi.fn()} onAnswer={vi.fn()} onToggleHighlight={vi.fn()} onNote={vi.fn()} />
  );
const note = () => document.querySelector('[data-fidelity]');

describe('the fidelity note of an item card', () => {
  it('Q1: a sketch says it is a sketch, whether the item or the round says so; the item can say it is real', () => {
    const plain = item('I-1');
    card({ ...roundOf([plain]), fidelity: 'sketch' }, plain);
    expect(note()?.textContent).toBe('A sketch, not the real app: the final look can differ.');
    document.body.innerHTML = '';
    card(roundOf([plain]), { ...plain, fidelity: 'sketch' });
    expect(note()?.getAttribute('data-fidelity')).toBe('sketch');
    document.body.innerHTML = '';
    card({ ...roundOf([plain]), fidelity: 'sketch' }, { ...plain, fidelity: 'real' });
    expect(note()).toBeNull();
  });

  it('Q2: a real picture, and an item that says nothing, show no note', () => {
    const plain = item('I-1');
    card({ ...roundOf([plain]), fidelity: 'real' }, plain);
    expect(note()).toBeNull();
    document.body.innerHTML = '';
    card(roundOf([plain]), plain);
    expect(note()).toBeNull();
  });
});
