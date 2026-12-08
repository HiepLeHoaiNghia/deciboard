// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { type RefObject, useEffect } from 'react';

/** Listens to the host's revisions of the page; the function it returns stops listening. */
export type Changes = (onRevision: (revision: number) => void) => () => void;

type Hooks = {
  /** Reloads the frame. */
  reload: () => void;
  /** Whether a note is being typed. */
  editing: () => boolean;
};

/**
 * Turns revisions into frame reloads. The first revision is the page the board started on. A different one is a change: one reload,
 * however many revisions were missed, and while a note is being typed it waits for `idle()` (the end of the typing).
 */
export function createReloader({ reload, editing }: Hooks) {
  let seen: number | null = null;
  let waiting = false;
  const settle = () => {
    if (waiting && !editing()) {
      waiting = false;
      reload();
    }
  };
  return {
    revision: (revision: number) => {
      const first = seen === null;
      const same = seen === revision;
      seen = revision;
      if (!first && !same) {
        waiting = true;
        settle();
      }
    },
    idle: settle
  };
}

const isNote = (target: EventTarget | null) =>
  target instanceof HTMLTextAreaElement && target.closest('.rb-note, .rb-vd-box') !== null;

/**
 * A note is being edited from its first keystroke until it loses the focus. A note that has the focus and no typing is not being
 * edited. `onIdle` runs when the editing ends.
 */
export function trackEditing(doc: Document, onIdle: () => void) {
  let dirty = false;
  const onInput = (event: Event) => {
    dirty ||= isNote(event.target);
  };
  const onFocusOut = (event: Event) => {
    if (dirty && isNote(event.target)) {
      dirty = false;
      onIdle();
    }
  };
  doc.addEventListener('input', onInput);
  doc.addEventListener('focusout', onFocusOut);
  return {
    editing: () => dirty,
    stop: () => {
      dirty = false;
      doc.removeEventListener('input', onInput);
      doc.removeEventListener('focusout', onFocusOut);
    }
  };
}

/**
 * Reloads the document the frame shows now, so a state opened in place stays. A page of another origin (`--no-inject`) refuses
 * `reload()`; its address is loaded again instead, which a cross-origin window allows.
 */
export function reloadFrame(frame: HTMLIFrameElement | null): void {
  try {
    frame?.contentWindow?.location.reload();
  } catch {
    const address = frame?.getAttribute('src');
    if (address) {
      frame?.contentWindow?.location.replace(address);
    }
  }
}

/** The host's event stream (`/__rb/watch`) as `Changes`: the browser reconnects it by itself, and each connect says the revision it is at. `connect` is a seam for a test. */
export function eventSourceChanges(
  url = '/__rb/watch',
  connect: (address: string) => EventSource = (address) => new EventSource(address)
): Changes {
  return (onRevision) => {
    const source = connect(url);
    source.onmessage = (event: MessageEvent<string>) => {
      try {
        const body: unknown = JSON.parse(event.data);
        if (typeof body === 'object' && body !== null && 'revision' in body && typeof body.revision === 'number') {
          onRevision(body.revision);
        }
      } catch {
        // Not a revision: nothing to do.
      }
    };
    return () => source.close();
  };
}

/** Reloads the frame when `changes` reports a new revision. `changes` must be the same function between renders (it is subscribed once). */
export function useFrameReload(frame: RefObject<HTMLIFrameElement | null>, changes: Changes | undefined): void {
  useEffect(() => {
    if (!changes) {
      return undefined;
    }
    let idle: () => void = () => undefined;
    const tracker = trackEditing(document, () => idle());
    const reloader = createReloader({ reload: () => reloadFrame(frame.current), editing: tracker.editing });
    ({ idle } = reloader);
    const stop = changes(reloader.revision);
    return () => {
      stop();
      tracker.stop();
    };
  }, [changes, frame]);
}
