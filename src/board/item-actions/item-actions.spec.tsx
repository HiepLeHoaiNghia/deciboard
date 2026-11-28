import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Feedback } from '../../core/feedback';
import { item, option, roundOf } from '../../core/lint-test-rounds';

import { ItemActions } from './index';

const subject = item('I-1', { question: 'Which store?', options: [option('a', 'Alpha'), option('b', 'Beta')] });
const round = roundOf([subject]);
const paths = { round: '/w/r.round.json', answers: '/w/r.round.answers.json' };

const show = (over: Partial<Parameters<typeof ItemActions>[0]> = {}) => {
  const calls = { onRequestRevision: vi.fn(), writeText: vi.fn().mockResolvedValue(undefined) };
  render(<ItemActions round={round} item={subject} answer={undefined} revised={false} paths={paths} {...calls} {...over} />);
  return calls;
};
const choose = (reasons: string[], note: string) => {
  for (const reason of reasons) fireEvent.click(screen.getByRole('checkbox', { name: reason }));
  if (note) fireEvent.change(screen.getByRole('textbox', { name: /Note for the agent/ }), { target: { value: note } });
};

describe('the item actions', () => {
  it('C1: the reasons are chips to tick; Request revision hands the chosen reasons and the note to the board', () => {
    const calls = show();
    expect(screen.getAllByRole('checkbox')).toHaveLength(6);
    choose(['Unclear wording', 'Needs an example'], 'be concrete');
    fireEvent.click(screen.getByRole('button', { name: 'Request revision' }));
    expect(calls.onRequestRevision).toHaveBeenCalledExactlyOnceWith(['Unclear wording', 'Needs an example'], 'be concrete');
  });

  it('C2: Copy for agent puts the Markdown with the item, the answers path and "ONLY item" on the clipboard, and says it did', async () => {
    const calls = show({ answer: { answer: 'b', note: '', timestamp: 't' } });
    choose(['Other'], 'see below');
    fireEvent.click(screen.getByRole('button', { name: 'Copy for agent' }));
    await waitFor(() => expect(calls.writeText).toHaveBeenCalledOnce());
    const text = calls.writeText.mock.calls[0][0] as string;
    expect(text).toContain('I-1');
    expect(text).toContain('Which store?');
    expect(text).toContain(paths.answers);
    expect(text).toContain('Revise ONLY item I-1');
    expect(text).toContain('Beta');
    expect(await screen.findByText(/Copied/)).toBeTruthy();
    expect(calls.onRequestRevision).not.toHaveBeenCalled();
  });

  it('C3: when the clipboard is refused the text is shown, selected, with a message saying to copy it by hand', async () => {
    show({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    fireEvent.click(screen.getByRole('button', { name: 'Copy for agent' }));
    const box = (await screen.findByRole('textbox', { name: 'Text for the agent' })) as HTMLTextAreaElement;
    expect(box.readOnly).toBe(true);
    expect(box.value).toContain('Revise ONLY item I-1');
    expect(box.selectionEnd - box.selectionStart).toBe(box.value.length);
    expect(screen.getByRole('status').textContent).toMatch(/clipboard was refused/i);
  });

  it('C4: an item with a request says Needs revision with its reasons; a revised item says Revised; an ordinary item says neither', () => {
    const request: Feedback = { item: 'I-1', kind: 'revision', reasons: ['Unclear wording'], note: 'n', timestamp: 't' };
    const { unmount } = render(<ItemActions round={round} item={subject} answer={undefined} revised={false} paths={paths} feedback={request} onRequestRevision={vi.fn()} writeText={vi.fn()} />);
    expect(screen.getByText(/Needs revision/).textContent).toContain('Unclear wording');
    unmount();
    const second = render(<ItemActions round={round} item={subject} answer={undefined} revised paths={paths} onRequestRevision={vi.fn()} writeText={vi.fn()} />);
    expect(screen.getByText('Revised')).toBeTruthy();
    second.unmount();
    show();
    expect(screen.queryByText(/Needs revision/)).toBeNull();
    expect(screen.queryByText('Revised')).toBeNull();
  });
});
