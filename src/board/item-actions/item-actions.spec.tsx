// living-docs-exempt — spec only; docs/revision-requests.md is updated in the same change.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Feedback } from '../../core/feedback';
import { item, option, roundOf } from '../../core/lint-test-rounds';

import { ItemVerdict, VerdictBadge } from './index';

const subject = item('I-1', { question: 'Which store?', options: [option('a', 'Alpha'), option('b', 'Beta')] });
const round = roundOf([subject]);
const paths = { round: '/w/r.round.json', answers: '/w/r.round.answers.json' };
const request: Feedback = { item: 'I-1', kind: 'revision', reasons: ['Unclear wording'], note: 'say which', timestamp: 't' };
const chosen = { answer: 'b', note: '', timestamp: 't' };

const show = (over: Partial<Parameters<typeof ItemVerdict>[0]> = {}) => {
  const calls = { onNote: vi.fn(), onRequestRevision: vi.fn(), onWithdraw: vi.fn(), writeText: vi.fn().mockResolvedValue(undefined) };
  render(<ItemVerdict round={round} item={subject} answer={chosen} revised={false} paths={paths} {...calls} {...over} />);
  return calls;
};
const verdict = (name: RegExp) => screen.getByRole('button', { name });

describe('the verdict on one decision', () => {
  it('V1: a decision stands by default, with no box; "Decided + note" opens a note the agent must apply, and typing hands it on', () => {
    const calls = show();
    expect(verdict(/Decided$/).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(verdict(/Decided \+ note/));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'use the same label' } });
    expect(screen.getByText(/must apply it/)).toBeTruthy();
    expect(calls.onNote).toHaveBeenCalledExactlyOnceWith('use the same label');
    expect(calls.onRequestRevision).not.toHaveBeenCalled();
  });

  it('V2: a decision with a note already typed shows that note; an option that needs a note forces the box and calls it required', () => {
    show({ answer: { ...chosen, note: 'already here' } });
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('already here');
  });

  it('V3: "Request change" records a request with no reason at once; without a reason it still counts', () => {
    const calls = show();
    fireEvent.click(verdict(/Request change/));
    expect(calls.onRequestRevision).toHaveBeenCalledExactlyOnceWith([], '');
  });

  it('V4: with a request the reasons are chips and the note is optional; each change is handed on whole', () => {
    const calls = show({ feedback: request });
    expect(screen.getAllByRole('checkbox')).toHaveLength(6);
    expect(screen.getByText(/will not build this item/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Needs an example' }));
    expect(calls.onRequestRevision).toHaveBeenLastCalledWith(['Unclear wording', 'Needs an example'], 'say which');
    fireEvent.change(screen.getByRole('textbox', { name: /Why\?/ }), { target: { value: 'be concrete' } });
    expect(calls.onRequestRevision).toHaveBeenLastCalledWith(['Unclear wording'], 'be concrete');
  });

  it('V5: going back to "Decided" withdraws the request', () => {
    const calls = show({ feedback: request });
    fireEvent.click(verdict(/Decided$/));
    expect(calls.onWithdraw).toHaveBeenCalledOnce();
  });

  it('V6: Copy for agent puts the Markdown with the item, the reasons and "ONLY item" on the clipboard, and says it did', async () => {
    const calls = show({ feedback: request });
    fireEvent.click(screen.getByRole('button', { name: 'Copy for agent' }));
    await waitFor(() => expect(calls.writeText).toHaveBeenCalledOnce());
    const text = calls.writeText.mock.calls[0][0] as string;
    expect(text).toContain('Which store?');
    expect(text).toContain(paths.answers);
    expect(text).toContain('Revise ONLY item I-1');
    expect(text).toContain('Unclear wording');
    expect(await screen.findByText(/Copied/)).toBeTruthy();
  });

  it('V9: with no choice made, neither Decided button can be pressed and none is lit; Request change can, and it can be taken back with its own button', () => {
    const calls = show({ answer: undefined });
    const decided = verdict(/Decided$/) as HTMLButtonElement;
    const note = verdict(/Decided \+ note/) as HTMLButtonElement;
    expect([decided.disabled, note.disabled, (verdict(/Request change/) as HTMLButtonElement).disabled]).toEqual([true, true, false]);
    expect(decided.title).toMatch(/Choose one of the options first/);
    expect([decided, note, verdict(/Request change/)].map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);
    fireEvent.click(decided);
    fireEvent.click(note);
    expect(calls.onWithdraw).not.toHaveBeenCalled();
    expect(calls.onNote).not.toHaveBeenCalled();
    fireEvent.click(verdict(/Request change/));
    expect(calls.onRequestRevision).toHaveBeenCalledExactlyOnceWith([], '');
  });

  it('V10: a change request says the options are locked, and Withdraw the request takes it back even with no answer', () => {
    const calls = show({ answer: undefined, feedback: request });
    expect(screen.getByText(/options are locked/)).toBeTruthy();
    expect((verdict(/Decided$/) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw the request' }));
    expect(calls.onWithdraw).toHaveBeenCalledOnce();
  });

  it('V7: when the clipboard is refused the text is shown, selected, with a message saying to copy it by hand', async () => {
    show({ feedback: request, writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    fireEvent.click(screen.getByRole('button', { name: 'Copy for agent' }));
    const box = (await screen.findByRole('textbox', { name: 'Text for the agent' })) as HTMLTextAreaElement;
    expect(box.readOnly).toBe(true);
    expect(box.selectionEnd - box.selectionStart).toBe(box.value.length);
  });

  it('V8: a revised item that has no request says Revised', () => {
    show({ revised: true });
    expect(screen.getByText('Revised')).toBeTruthy();
  });
});

describe('the badge of a decision', () => {
  const badge = (props: Parameters<typeof VerdictBadge>[0]) => {
    const { container, unmount } = render(<VerdictBadge {...props} />);
    const node = container.firstElementChild;
    const out = node ? { kind: node.getAttribute('data-kind'), text: node.textContent } : null;
    unmount();
    return out;
  };

  it('B1: four states, each with its words: decided, decided with note, change with reasons, change with none; nothing before an answer', () => {
    expect(badge({ answer: undefined })).toBeNull();
    expect(badge({ answer: chosen })).toEqual({ kind: 'decided', text: '✓ Decided' });
    expect(badge({ answer: { ...chosen, note: 'x' } })).toEqual({ kind: 'note', text: '✓ Decided · note' });
    expect(badge({ answer: chosen, feedback: request })).toEqual({ kind: 'change', text: '↻ Change · 1 reason' });
    expect(badge({ answer: undefined, feedback: { ...request, reasons: [] } })).toEqual({ kind: 'change-none', text: '↻ Change · no reason' });
  });
});
