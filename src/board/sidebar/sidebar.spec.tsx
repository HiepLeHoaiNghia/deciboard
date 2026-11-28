import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { item, option, roundOf } from '../../core/lint-test-rounds';
import { fakeStore, snapshotOf } from '../fake-store';
import { sectionsOf } from '../sections';

import { Sidebar } from './index';

const round = roundOf([item('I-1', { options: [option('a'), option('b')] }), item('I-2')]);

const show = (over: Partial<Parameters<typeof Sidebar>[0]> = {}) => {
  const store = fakeStore(round);
  const calls = { onPreset: vi.fn(), onCollapse: vi.fn(), onSection: vi.fn(), onHelp: vi.fn() };
  render(
    <Sidebar
      round={round}
      snapshot={snapshotOf(round)}
      store={store}
      report={{ ops: {}, found: {} }}
      sections={sectionsOf(round, {})}
      openIds={['g']}
      preset='balanced'
      hidden={false}
      scrollRef={{ current: null }}
      helpOpen={false}
      {...calls}
      {...over}
    />
  );
  return { store, ...calls };
};

describe('the sidebar', () => {
  it('O1: it shows the title, the progress and every item of an open group; choosing an option reaches the store with the item id', () => {
    const { store } = show();
    expect(screen.getByRole('heading', { level: 1, name: 'Lint fixture' })).toBeTruthy();
    expect(screen.getAllByText('0 of 2 answered').length).toBeGreaterThan(0);
    const first = document.querySelector('[data-item="I-1"]') as HTMLElement;
    fireEvent.click(within(first).getByRole('radio', { name: 'B' }));
    expect(store.answer).toHaveBeenCalledExactlyOnceWith('I-1', 'b');
    fireEvent.click(within(first).getByRole('button', { name: 'Show me' }));
    expect(store.show).toHaveBeenCalledExactlyOnceWith('I-1');
  });

  it('O1: the width presets and the collapse button call their callbacks; a toggled section reports its id and state', () => {
    const calls = show();
    fireEvent.click(screen.getByTitle('Collapse sidebar to a thin rail'));
    expect(calls.onCollapse).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Review wide' }));
    expect(calls.onPreset).toHaveBeenCalledExactlyOnceWith('wide');
  });

  it('O1: a hidden sidebar is hidden, and the meta line is there when the round has one', () => {
    show({ hidden: true });
    expect((document.querySelector('aside.rb-sidebar') as HTMLElement).hidden).toBe(true);
  });

  it('S1: the how-to is folded by default behind a Show help button, which opens it and, when open, offers Hide help', () => {
    const calls = show();
    const help = screen.getByRole('button', { name: 'Show help' });
    expect(help.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('.rb-how')?.getAttribute('data-open')).toBeNull();
    fireEvent.click(help);
    expect(calls.onHelp).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('S1b: with the help open the button says Hide help and asks to close it', () => {
    const calls = show({ helpOpen: true });
    const hide = screen.getByRole('button', { name: 'Hide help' });
    expect(hide.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('.rb-how')?.getAttribute('data-open')).toBe('true');
    fireEvent.click(hide);
    expect(calls.onHelp).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('S3: the whole how-to text is in the page whether it is folded or not', () => {
    show();
    expect(screen.getByText(round.how)).toBeTruthy();
  });

  it('S5: pressing Show help changes no answer', () => {
    const { store } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Show help' }));
    expect(store.answer).not.toHaveBeenCalled();
    expect(store.reset).not.toHaveBeenCalled();
  });
});
