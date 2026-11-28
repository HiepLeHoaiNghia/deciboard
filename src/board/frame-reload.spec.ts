import { afterEach, describe, expect, it, vi } from 'vitest';

import { createReloader, eventSourceChanges, reloadFrame, trackEditing } from './frame-reload';

describe('createReloader', () => {
  const make = (editing = false) => {
    const state = { editing };
    const reload = vi.fn();
    return { state, reload, reloader: createReloader({ reload, editing: () => state.editing }) };
  };

  it('takes the first revision as the page the board starts on: no reload', () => {
    const { reloader, reload } = make();
    reloader.revision(0);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload for the same revision again (an event stream that reconnects says where it is)', () => {
    const { reloader, reload } = make();
    reloader.revision(3);
    reloader.revision(3);
    reloader.revision(3);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once for a new revision', () => {
    const { reloader, reload } = make();
    reloader.revision(0);
    reloader.revision(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads once for a jump: a board that missed several changes while the stream was down', () => {
    const { reloader, reload } = make();
    reloader.revision(0);
    reloader.revision(4);
    expect(reload).toHaveBeenCalledTimes(1);
    reloader.revision(4);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits while a note is being typed, then reloads once when the typing is over', () => {
    const { reloader, reload, state } = make();
    reloader.revision(0);
    state.editing = true;
    reloader.revision(1);
    reloader.revision(2);
    expect(reload).not.toHaveBeenCalled();
    reloader.idle();
    expect(reload).not.toHaveBeenCalled();
    state.editing = false;
    reloader.idle();
    expect(reload).toHaveBeenCalledTimes(1);
    reloader.idle();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('has nothing to do when the typing is over and no change came', () => {
    const { reloader, reload } = make();
    reloader.revision(0);
    reloader.idle();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('trackEditing', () => {
  const note = () => {
    document.body.innerHTML =
      '<label class="rb-note"><textarea></textarea></label><textarea class="rb-field" readonly></textarea><input id="other">';
    return document.querySelector('.rb-note textarea') as HTMLTextAreaElement;
  };
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is editing from the first keystroke in a note until the note loses the focus', () => {
    const field = note();
    const idle = vi.fn();
    const tracker = trackEditing(document, idle);
    expect(tracker.editing()).toBe(false);
    field.focus();
    expect(tracker.editing()).toBe(false);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(tracker.editing()).toBe(true);
    field.blur();
    expect(tracker.editing()).toBe(false);
    expect(idle).toHaveBeenCalledTimes(1);
    tracker.stop();
  });

  it('says nothing for a field that is not a note, and for a note that lost the focus untouched', () => {
    const field = note();
    const idle = vi.fn();
    const tracker = trackEditing(document, idle);
    (document.querySelector('.rb-field') as HTMLTextAreaElement).dispatchEvent(new Event('input', { bubbles: true }));
    (document.getElementById('other') as HTMLInputElement).dispatchEvent(new Event('input', { bubbles: true }));
    expect(tracker.editing()).toBe(false);
    field.focus();
    field.blur();
    expect(idle).not.toHaveBeenCalled();
    tracker.stop();
  });

  it('stops listening when told to', () => {
    const field = note();
    const idle = vi.fn();
    const tracker = trackEditing(document, idle);
    tracker.stop();
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(tracker.editing()).toBe(false);
  });
});

describe('reloadFrame', () => {
  const frame = (location: { reload: () => void; replace: (to: string) => void }, src = '/page.html') => {
    const element = document.createElement('iframe');
    element.setAttribute('src', src);
    Object.defineProperty(element, 'contentWindow', { value: { location } });
    return element;
  };

  it('reloads the document the frame shows now (a state opened in place stays)', () => {
    const location = { reload: vi.fn(), replace: vi.fn() };
    reloadFrame(frame(location));
    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(location.replace).not.toHaveBeenCalled();
  });

  it('loads the address of the frame again when the page is another origin and refuses reload', () => {
    const location = {
      reload: vi.fn(() => {
        throw new DOMException('Blocked a frame from accessing a cross-origin frame.', 'SecurityError');
      }),
      replace: vi.fn()
    };
    reloadFrame(frame(location, 'http://127.0.0.1:6006/x'));
    expect(location.replace).toHaveBeenCalledWith('http://127.0.0.1:6006/x');
  });

  it('does nothing without a frame', () => {
    expect(() => reloadFrame(null)).not.toThrow();
  });
});

describe('eventSourceChanges', () => {
  class FakeSource {
    static all: FakeSource[] = [];
    onmessage: ((event: { data: string }) => void) | null = null;
    closed = false;
    constructor(readonly url: string) {
      FakeSource.all.push(this);
    }
    close() {
      this.closed = true;
    }
  }

  const connect = (address: string) => new FakeSource(address) as unknown as EventSource;

  afterEach(() => {
    FakeSource.all = [];
  });

  it('listens to the host’s event stream, hands over each revision and closes when told to', () => {
    const heard: number[] = [];
    const stop = eventSourceChanges('/__rb/watch', connect)((revision) => heard.push(revision));
    const [source] = FakeSource.all;
    expect(source.url).toBe('/__rb/watch');
    source.onmessage?.({ data: '{"revision":0}' });
    source.onmessage?.({ data: '{"revision":2}' });
    expect(heard).toEqual([0, 2]);
    stop();
    expect(source.closed).toBe(true);
  });

  it('ignores a message that is not a revision', () => {
    const heard: number[] = [];
    eventSourceChanges('/__rb/watch', connect)((revision) => heard.push(revision));
    const [source] = FakeSource.all;
    source.onmessage?.({ data: 'not json' });
    source.onmessage?.({ data: '{"revision":"x"}' });
    source.onmessage?.({ data: '{}' });
    expect(heard).toEqual([]);
  });
});
