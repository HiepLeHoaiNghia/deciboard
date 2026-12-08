import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { item, option, roundOf } from '../../core/lint-test-rounds';

import { ItemCard } from './index';

const withHighlight = item('I-1', { options: [option('rest', 'REST', { recommended: true }), option('gql', 'GraphQL')], highlight: { selector: '.x', label: 'the button' } });
const round = roundOf([withHighlight]);

const show = (props: Partial<Parameters<typeof ItemCard>[0]> = {}) => {
  const calls = { onShow: vi.fn(), onAnswer: vi.fn(), onToggleHighlight: vi.fn(), onNote: vi.fn() };
  render(
    <ItemCard
      round={round}
      item={withHighlight}
      answer={undefined}
      highlighted={false}
      shown={false}
      conflictsWith={[]}
      missed={[]}
      notFound={false}
      {...calls}
      {...props}
    />
  );
  return calls;
};

describe('the item card', () => {
  it('I1: nothing is chosen at first, and each interaction calls exactly one callback with the right argument', () => {
    const calls = show();
    for (const radio of screen.getAllByRole('radio')) expect((radio as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole('radio', { name: /GraphQL/ }));
    expect(calls.onAnswer).toHaveBeenCalledExactlyOnceWith('gql');
    fireEvent.click(screen.getByRole('radio', { name: /No preference/ }));
    expect(calls.onAnswer).toHaveBeenLastCalledWith('none');
    fireEvent.click(screen.getByRole('button', { name: 'Show me' }));
    expect(calls.onShow).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(calls.onToggleHighlight).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'because' } });
    expect(calls.onNote).toHaveBeenCalledExactlyOnceWith('because');
    expect(calls.onShow).toHaveBeenCalledOnce();
  });

  it('I2: the answer in the props is the one that is checked, the recommended option is tagged, and a conflict is flagged', () => {
    show({ answer: { answer: 'rest', note: 'n', timestamp: 't' }, conflictsWith: ['I-2'] });
    expect((screen.getByRole('radio', { name: /REST/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('Recommended')).toBeTruthy();
    expect(screen.getByText(/Conflicts with I-2/)).toBeTruthy();
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('n');
  });

  it('I2b: pressing the option that is already chosen takes the decision back (once); pressing another option does not', () => {
    const onClear = vi.fn();
    const calls = show({ answer: { answer: 'rest', note: '', timestamp: 't' }, onClear });
    fireEvent.click(screen.getByRole('radio', { name: /GraphQL/ }));
    expect(onClear).not.toHaveBeenCalled();
    expect(calls.onAnswer).toHaveBeenCalledExactlyOnceWith('gql');
    fireEvent.click(screen.getByRole('radio', { name: /REST/ }));
    expect(onClear).toHaveBeenCalledOnce();
  });
});

const card = (extra: Partial<Parameters<typeof item>[1]>) => {
  const subject = item('I-1', { ...extra });
  render(
    <ItemCard
      round={roundOf([subject])}
      item={subject}
      answer={undefined}
      highlighted={false}
      shown={false}
      conflictsWith={[]}
      missed={[]}
      notFound={false}
      onShow={vi.fn()}
      onAnswer={vi.fn()}
      onToggleHighlight={vi.fn()}
      onNote={vi.fn()}
    />
  );
};
const summaryLine = () => document.querySelector('.rb-summary');
const details = () => document.querySelector('details.rb-details') as HTMLDetailsElement;

describe('the summary and the details of an item card', () => {
  it('C1: the summary is shown under the question, and the whole why is in Details', () => {
    card({ summary: 'Pick one store.', why: 'Because of X. And because of Y.' });
    expect(summaryLine()?.textContent).toBe('Pick one store.');
    expect(details().textContent).toContain('Because of X. And because of Y.');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('C2: Details is closed at first and has labelled blocks for Where, Example and What changes on screen', () => {
    card({ summary: 'Pick one store.' });
    expect(details().open).toBe(false);
    expect(details().querySelector('summary')?.textContent).toBe('Details');
    const text = details().textContent ?? '';
    expect(text).toContain('Where');
    expect(text).toContain('In the backend');
    expect(text).toContain('Example');
    expect(text).toContain('For example, one or the other.');
    expect(text).toContain('What changes on screen');
    expect(text).toContain('Nothing on the screen changes.');
    expect(text).not.toContain('Why');
  });

  it('C3: with no summary the first sentence of why is the summary; Show more reveals the rest, Show less takes it back; Details has no Why block', () => {
    card({ why: 'First sentence here. Second sentence follows.' });
    expect(summaryLine()?.textContent).toBe('First sentence here.');
    expect(details().textContent).not.toContain('Why');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(summaryLine()?.textContent).toBe('First sentence here. Second sentence follows.');
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(summaryLine()?.textContent).toBe('First sentence here.');
  });

  it('C4: a why of one short sentence has no Show more', () => {
    card({ why: 'Only one short sentence.' });
    expect(summaryLine()?.textContent).toBe('Only one short sentence.');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('C5: markup in a summary is shown as text, and an item with no summary and no why has no summary line', () => {
    card({ summary: '<b>x</b>' });
    expect(summaryLine()?.textContent).toBe('<b>x</b>');
    expect(summaryLine()?.querySelector('b')).toBeNull();
    document.body.innerHTML = '';
    card({});
    expect(summaryLine()).toBeNull();
  });
});
