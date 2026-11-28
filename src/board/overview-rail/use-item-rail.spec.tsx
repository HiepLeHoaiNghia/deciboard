import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { item, roundOf } from '../../core/lint-test-rounds';

import { useItemRail } from './index';

const round = roundOf([item('I-1'), item('I-2', { group: 'g' })]);
const at = '2026-11-09T00:00:00.000Z';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('useItemRail', () => {
  it('U1: it lists the items with their statuses, and nothing is current at first', () => {
    const { result } = renderHook(() => useItemRail(round, { 'I-1': { answer: 'a', note: '', timestamp: at } }, vi.fn()));
    expect(result.current.items.map((entry) => [entry.id, entry.status])).toEqual([
      ['I-1', 'answered'],
      ['I-2', 'unanswered']
    ]);
    expect(result.current.current).toBeNull();
  });

  it('U2: selecting an item makes it current and opens its group; an unknown id does nothing', () => {
    const openGroup = vi.fn();
    const { result } = renderHook(() => useItemRail(round, {}, openGroup));
    act(() => result.current.select('nope'));
    expect(result.current.current).toBeNull();
    expect(openGroup).not.toHaveBeenCalled();
    act(() => result.current.select('I-2'));
    expect(result.current.current).toBe('I-2');
    expect(openGroup).toHaveBeenCalledExactlyOnceWith('g');
  });

  it('U3: once drawn, the card is scrolled into view and takes the keyboard focus', async () => {
    const sidebar = document.body.appendChild(document.createElement('aside'));
    sidebar.className = 'rb-sidebar';
    const card = sidebar.appendChild(document.createElement('div'));
    card.dataset.item = 'I-2';
    card.tabIndex = -1;
    card.scrollIntoView = vi.fn();
    const { result } = renderHook(() => useItemRail(round, {}, vi.fn()));
    act(() => result.current.select('I-2'));
    await waitFor(() => expect(document.activeElement).toBe(card));
    expect(card.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });
});
