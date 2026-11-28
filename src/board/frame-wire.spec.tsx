import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOARD_SOURCE, type PageToPanel, type PanelToPage, toPanel } from '../core/messages';
import type { Round } from '../core/round-types';
import { validateRound } from '../core/round-validate';
import fixture from '../host/fixtures/round.json';

import { ReviewBoard } from './review-board';

const checked = validateRound(fixture);
if (!checked.ok) {
  throw new Error('the fixture round is not valid');
}
const { round } = checked;
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};
const frame = () => screen.getByTitle('Page under review') as HTMLIFrameElement;
const item = (id: string) => document.querySelector(`[data-item="${id}"]`) as HTMLElement;

/** The messages the board has posted to the frame so far, unwrapped. */
const sent = (post: ReturnType<typeof vi.spyOn>): PanelToPage[] =>
  post.mock.calls.map(([envelope]) => {
    expect((envelope as { source: string }).source).toBe(BOARD_SOURCE);
    return (envelope as { message: PanelToPage }).message;
  });

const fromPage = (message: PageToPanel, source: Window | null = frame().contentWindow) =>
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: toPanel(message), source }));
  });

let post: ReturnType<typeof vi.spyOn>;
const show = (target = '/page.html') => {
  const view = render(<ReviewBoard round={round} target={target} layoutStorage={memory()} />);
  post = vi.spyOn(frame().contentWindow as Window, 'postMessage');
  return view;
};

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});
afterEach(() => vi.useRealTimers());

describe('the wire to the page', () => {
  it('sends nothing until the page says ready, then its whole state: clear, then the operations of each item', () => {
    show();
    fireEvent.click(within(item('A-1')).getByRole('radio', { name: /Oldest first/ }));
    expect(post).not.toHaveBeenCalled();
    fromPage({ type: 'ready' });
    const messages = sent(post);
    expect(messages[0]).toEqual({ type: 'clear' });
    expect(messages).toContainEqual({
      type: 'applyOps',
      itemId: 'A-1',
      ops: [{ op: 'reorder', selector: '#runs li', by: 'data-started', dir: 'asc' }]
    });
    expect(messages).toContainEqual({ type: 'clearOps', itemId: 'A-2' });
  });

  it('sends to the origin of the frame, never to *', () => {
    const first = show();
    fromPage({ type: 'ready' });
    expect(post.mock.calls.length).toBeGreaterThan(0);
    expect(post.mock.calls.every(([, origin]) => origin === window.location.origin)).toBe(true);
    first.unmount();
    show('http://example.test/page.html');
    fromPage({ type: 'ready' });
    expect(post.mock.calls.length).toBeGreaterThan(0);
    expect(post.mock.calls.at(-1)?.[1]).toBe('http://example.test');
  });

  it('applies the operations of a choice at once, and takes them away when the answer goes to No preference', () => {
    show();
    fromPage({ type: 'ready' });
    post.mockClear();
    fireEvent.click(within(item('A-2')).getByRole('radio', { name: /No button/ }));
    expect(sent(post)).toContainEqual({ type: 'applyOps', itemId: 'A-2', ops: [{ op: 'hide', selector: '#stop' }] });
    post.mockClear();
    fireEvent.click(within(item('A-2')).getByRole('radio', { name: /No preference/ }));
    expect(sent(post)).toContainEqual({ type: 'clearOps', itemId: 'A-2' });
  });

  it('sends Show me as a pulsing show of the target of the item', () => {
    show();
    fromPage({ type: 'ready' });
    post.mockClear();
    fireEvent.click(within(item('A-3')).getByRole('button', { name: 'Show me' }));
    expect(sent(post)).toContainEqual({
      type: 'show',
      target: '#banner',
      label: 'Decision A-3 is about this',
      pulse: true,
      accent: '#0b57d0'
    });
  });

  it('sends its state again when the page reloads and says ready again', () => {
    show();
    fromPage({ type: 'ready' });
    fireEvent.click(within(item('A-2')).getByRole('radio', { name: /Pause run/ }));
    post.mockClear();
    fromPage({ type: 'ready' });
    expect(sent(post)).toContainEqual({ type: 'setEffect', key: 'A2', value: 'pause' });
  });

  it('ignores a message that does not come from its frame, and one that is not a message of the page', () => {
    show();
    fromPage({ type: 'ready' }, window);
    fireEvent.click(within(item('A-1')).getByRole('radio', { name: /Oldest first/ }));
    expect(post).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { source: 'review-board-page', message: { type: 'ready', extra: 1 }, junk: true },
          source: null
        })
      );
      window.dispatchEvent(new MessageEvent('message', { data: 'ready', source: frame().contentWindow }));
    });
    expect(post).not.toHaveBeenCalled();
  });
});

describe('what the page says back', () => {
  it('says the page is connected once its script answered', () => {
    show();
    expect(screen.getByRole('status', { name: 'Page connection' }).textContent).toContain('Waiting');
    fromPage({ type: 'ready' });
    expect(screen.getByRole('status', { name: 'Page connection' }).textContent).toContain('Page connected');
  });

  it('says the page never answered when it loaded and no script said ready', () => {
    vi.useFakeTimers();
    show();
    fireEvent.load(frame());
    expect(screen.getByRole('status', { name: 'Page connection' }).textContent).toContain('Waiting');
    act(() => {
      vi.advanceTimersByTime(3100);
    });
    const text = screen.getByRole('status', { name: 'Page connection' }).textContent ?? '';
    expect(text).toContain('did not answer');
    expect(text).toContain('--no-inject');
  });

  it('does not call a page silent when it said ready before its load event', () => {
    vi.useFakeTimers();
    show();
    fromPage({ type: 'ready' });
    fireEvent.load(frame());
    act(() => {
      vi.advanceTimersByTime(3100);
    });
    expect(screen.getByRole('status', { name: 'Page connection' }).textContent).toContain('Page connected');
  });

  it('names the selectors an item operations missed', () => {
    show();
    fromPage({ type: 'ready' });
    fromPage({ type: 'opsApplied', itemId: 'A-2', matched: 0, missed: ['#stop'] });
    expect(item('A-2').textContent).toContain('nothing at #stop');
    fromPage({ type: 'ready' });
    expect(item('A-2').textContent).not.toContain('nothing at #stop');
  });

  it('says a Show me found nothing on this screen', () => {
    show();
    fromPage({ type: 'ready' });
    fireEvent.click(within(item('A-3')).getByRole('button', { name: 'Show me' }));
    expect(item('A-3').textContent).toContain('Outlined on the page.');
    fromPage({ type: 'targetsFound', target: '#banner', count: 0 });
    expect(item('A-3').textContent).toContain('nothing found for #banner');
  });
});

describe('a preview', () => {
  const withPreview = (preview: object): Round => ({
    ...round,
    items: round.items.map((entry) =>
      entry.id === 'A-3'
        ? {
            ...entry,
            options: entry.options.map((option) => (option.value === 'show' ? { ...option, preview } : option))
          }
        : entry
    )
  });
  const run = (preview: object) => {
    const view = render(<ReviewBoard round={withPreview(preview)} target='/page.html?v=1' layoutStorage={memory()} />);
    post = vi.spyOn(frame().contentWindow as Window, 'postMessage');
    return view;
  };

  it('shows another URL in the frame while its option is chosen, and the target again after', () => {
    run({ url: '/other.html' });
    expect(frame().getAttribute('src')).toBe('/page.html?v=1');
    fireEvent.click(within(item('A-3')).getByRole('radio', { name: /Yes, show the banner/ }));
    expect(frame().getAttribute('src')).toBe('/other.html');
    fireEvent.click(within(item('A-3')).getByRole('radio', { name: /No banner/ }));
    expect(frame().getAttribute('src')).toBe('/page.html?v=1');
  });

  it('sends a state as navigate, and returns the page to its own query when the answer goes', () => {
    run({ state: '?view=full' });
    fromPage({ type: 'ready' });
    post.mockClear();
    fireEvent.click(within(item('A-3')).getByRole('radio', { name: /Yes, show the banner/ }));
    expect(sent(post)).toContainEqual({ type: 'navigate', state: '?view=full' });
    post.mockClear();
    fireEvent.click(within(item('A-3')).getByRole('radio', { name: /No banner/ }));
    expect(sent(post)).toContainEqual({ type: 'navigate', state: '?v=1' });
  });

  it('shows a picture instead of the page and says where it comes from', () => {
    run({ image: '/mock.png' });
    expect(document.querySelector('.rb-picture')).toBeNull();
    fireEvent.click(within(item('A-3')).getByRole('radio', { name: /Yes, show the banner/ }));
    const picture = document.querySelector('.rb-picture') as HTMLElement;
    expect(picture.querySelector('img')?.getAttribute('src')).toBe('/mock.png');
    expect(picture.textContent).toContain('A-3');
  });
});
