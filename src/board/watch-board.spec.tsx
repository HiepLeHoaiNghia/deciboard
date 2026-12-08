// living-docs-exempt — spec only; docs/revision-requests.md is updated in the same change.
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rounds } from '../core/fixtures/rounds';
import type { Answers, Round } from '../core/round-types';

import type { Changes } from './frame-reload';
import { ReviewBoard } from './review-board';

const round = rounds[0] as Round;
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};

/** The host's event stream, by hand: `say(n)` is the host saying revision n. */
function stream() {
  let listener: ((revision: number) => void) | null = null;
  const stop = vi.fn();
  const changes: Changes = (onRevision) => {
    listener = onRevision;
    return () => {
      listener = null;
      stop();
    };
  };
  return {
    changes,
    stop,
    say: (revision: number) => act(() => listener?.(revision)),
    listening: () => listener !== null
  };
}

/** jsdom does not navigate: the frame gets a `location` that counts. */
function counted() {
  const frame = document.querySelector('iframe') as HTMLIFrameElement;
  const location = { reload: vi.fn(), replace: vi.fn() };
  Object.defineProperty(frame, 'contentWindow', { value: { location, postMessage: vi.fn() }, configurable: true });
  return { frame, location };
}

const item = (id: string) => document.querySelector(`[data-item="${id}"]`) as HTMLElement;

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});
afterEach(() => cleanup());

const show = (changes?: Changes, props: Partial<Parameters<typeof ReviewBoard>[0]> = {}) =>
  render(<ReviewBoard round={round} target='/page.html' layoutStorage={memory()} changes={changes} {...props} />);

describe('the frame reloads when the host says the page changed', () => {
  it('reloads the frame once for a new revision, and not for the first one or a repeat', () => {
    const host = stream();
    show(host.changes);
    const { location } = counted();
    host.say(0);
    host.say(0);
    expect(location.reload).not.toHaveBeenCalled();
    host.say(1);
    expect(location.reload).toHaveBeenCalledTimes(1);
    host.say(1);
    expect(location.reload).toHaveBeenCalledTimes(1);
  });

  it('listens to nothing without --watch (no changes given)', () => {
    show();
    expect(document.querySelector('iframe')).not.toBeNull();
  });

  it('stops listening when the board goes away', () => {
    const host = stream();
    const view = show(host.changes);
    expect(host.listening()).toBe(true);
    view.unmount();
    expect(host.stop).toHaveBeenCalledTimes(1);
    expect(host.listening()).toBe(false);
  });

  it('reloads the frame only: the board stays mounted, keeps its answers, its notes and its sections', () => {
    const host = stream();
    const saved: Answers[] = [];
    const view = show(host.changes, { onAnswers: (answers) => saved.push(answers) });
    const root = view.container.querySelector('.rb-root');
    const { location } = counted();
    const first = round.items[0];
    fireEvent.click(within(item(first.id)).getAllByRole('radio')[0]);
    fireEvent.click(within(item(first.id)).getByRole('button', { name: /Decided \+ note/ }));
    const note = within(item(first.id)).getByPlaceholderText('Anything the agent should know') as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: 'keep this' } });
    const writes = saved.length;
    host.say(0);
    host.say(1);
    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector('.rb-root')).toBe(root);
    expect(within(item(first.id)).getAllByRole('radio')[0]).toHaveProperty('checked', true);
    expect(
      (within(item(first.id)).getByPlaceholderText('Anything the agent should know') as HTMLTextAreaElement).value
    ).toBe('keep this');
    expect(saved).toHaveLength(writes);
    expect(saved.at(-1)?.[first.id]?.note).toBe('keep this');
  });

  it('reloads the document in the frame, not the frame: the same element, the same src', () => {
    const host = stream();
    show(host.changes);
    const { frame, location } = counted();
    host.say(0);
    host.say(1);
    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(document.querySelector('iframe')).toBe(frame);
    expect(frame.getAttribute('src')).toBe('/page.html');
  });
});

describe('a note being typed is not interrupted', () => {
  const type = (value: string) => {
    fireEvent.click(within(item(round.items[0].id)).getAllByRole('radio')[0]);
    fireEvent.click(within(item(round.items[0].id)).getByRole('button', { name: /Decided \+ note/ }));
    const field = within(item(round.items[0].id)).getByPlaceholderText('Anything the agent should know');
    field.focus();
    fireEvent.input(field, { target: { value } });
    return field;
  };

  it('defers the reload while the note has the focus with text typed, and reloads once at blur', () => {
    const host = stream();
    show(host.changes);
    const { location } = counted();
    host.say(0);
    const field = type('half a thought');
    host.say(1);
    host.say(2);
    expect(location.reload).not.toHaveBeenCalled();
    act(() => field.blur());
    expect(location.reload).toHaveBeenCalledTimes(1);
  });

  it('does not defer for a note that has the focus but no typing yet', () => {
    const host = stream();
    show(host.changes);
    const { location } = counted();
    host.say(0);
    fireEvent.click(within(item(round.items[0].id)).getAllByRole('radio')[0]);
    fireEvent.click(within(item(round.items[0].id)).getByRole('button', { name: /Decided \+ note/ }));
    within(item(round.items[0].id)).getByPlaceholderText('Anything the agent should know').focus();
    host.say(1);
    expect(location.reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload at blur when nothing changed meanwhile', () => {
    const host = stream();
    show(host.changes);
    const { location } = counted();
    host.say(0);
    const field = type('typing');
    act(() => field.blur());
    expect(location.reload).not.toHaveBeenCalled();
  });
});
