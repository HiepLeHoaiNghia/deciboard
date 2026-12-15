import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { fromPage, messagesOf, opsOf, type PageToPanel, stepsOf, withSteps } from '../core/messages'; // plan-exempt — a small part of issue 15. living-docs-exempt — docs/item-steps.md
import type { PreviewState } from '../core/protocol';
import { type Answers, NONE, type Round } from '../core/round-types';
import { scopeOf, wishOf } from '../core/scope';
import { storageKey } from '../core/storage';
import { createReviewStore, type ReviewStore, type Snapshot } from '../core/store';

import { createOpener } from './frame-open';
import { type FramePreview, nextPreview, previewOf } from './preview';
import { EMPTY_REPORT, type PageReport, scopedReport } from './report';
import { addressIn, originOf, searchOf, sendToPage } from './wire';

/** `waiting`: no word from the page yet. `connected`: its script answered. `silent`: it loaded and the script never answered. */
export type Connection = 'waiting' | 'connected' | 'silent';

const SILENT_AFTER_MS = 3000;

type Props = {
  round: Round;
  target: string;
  initialAnswers?: Answers;
  onAnswers?: (answers: Answers) => void;
};

/** A storage of one key: the store reads the answers it starts from and hands every change to the host instead of the browser. */
function seededStorage(round: Round, initial: Answers | undefined, onWrite: (answers: Answers) => void) {
  const data = new Map([[storageKey(round), JSON.stringify(initial ?? {})]]);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
      onWrite(JSON.parse(value) as Answers);
    }
  };
}

export type Board = {
  /** The store of the core, with Show me and an answer opening the state of their item first. */
  store: ReviewStore;
  snapshot: Snapshot;
  frameRef: React.RefObject<HTMLIFrameElement | null>;
  frameSrc: string;
  picture: FramePreview | null;
  /** What the page reported, about the items on the state it shows now. */
  report: PageReport;
  connection: Connection;
  /** The address (path and search) the page says it shows now, or `null` until it says. */
  address: string | null;
  /** What the board did to open a state that the page could not open itself; empty when nothing needs saying. */
  notice: string;
  onFrameLoad: () => void;
};

/**
 * The store of the core (answers, conflicts, effects, Show me, highlights), the messages it sends to the page in the frame, and what
 * the page says back. The page gets its state again every time it says `ready` or arrives at another state, so a reload of the
 * frame loses nothing, and what it is told is only what belongs to the state it shows.
 */
export function useBoard({ round, target, initialAnswers, onAnswers }: Props): Board {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const origin = useRef(originOf(target));
  const ready = useRef(false);
  /** The items whose steps were done on this page load; emptied when the page says `ready` again. */
  const stepped = useRef(new Set<string>());
  const sentState = useRef<string | null>(null);
  const shownAt = useRef<string | null>(null);
  const live = useRef({ onAnswers, target });
  live.current = { onAnswers, target };
  origin.current = originOf(target);

  const [store] = useState<ReviewStore>(() => {
    const holder: { store?: ReviewStore } = {};
    holder.store = createReviewStore({
      rounds: [round],
      storage: seededStorage(round, initialAnswers, (answers) => live.current.onAnswers?.(answers)),
      readHash: () => '',
      writeHash: () => undefined,
      owner: {},
      now: () => new Date().toISOString(),
      publish: (state: PreviewState) => {
        if (ready.current && holder.store) {
          const ops = opsOf(round, holder.store.getState().answers);
          const scoped = scopeOf(round, { ...state, ops }, live.current.target, shownAt.current);
          sendToPage(frameRef.current, origin.current, withSteps(round, messagesOf(scoped), stepped.current));
        }
      }
    });
    return holder.store;
  });
  const snapshot = useSyncExternalStore(store.subscribe, store.getState);

  // "No preference" is no answer: the frame stays where it is when that is all that changed.
  const before = useRef(snapshot.answers);
  const shown = useRef<FramePreview | null>(previewOf(round, snapshot.answers));
  if (before.current !== snapshot.answers) {
    shown.current = nextPreview(round, before.current, snapshot.answers, shown.current);
    before.current = snapshot.answers;
  }
  const preview = shown.current;

  const [connection, setConnection] = useState<Connection>('waiting');
  const [raw, setReport] = useState<PageReport>(EMPTY_REPORT);
  const [address, setAddress] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState<string | null>(null);
  const [readies, setReadies] = useState(0);
  const counts = useRef({ loads: 0, readies: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [opener] = useState(() =>
    createOpener({
      navigate: (state) => sendToPage(frameRef.current, origin.current, [{ type: 'navigate', state }]),
      load: (wanted) => {
        const frame = frameRef.current;
        const to = addressIn(live.current.target, wanted);
        shownAt.current = null;
        setLoaded(to);
        if (frame?.getAttribute('src') === to) {
          // The same address the frame was given: React sets nothing, so the frame is told to load it again.
          frame.contentWindow?.location.replace(to);
        }
      },
      say: setNotice
    })
  );

  // `loads` and `readies` only grow: a page that loaded more often than it said `ready` has no script.
  const settle = () => {
    clearTimeout(timer.current);
    if (counts.current.readies >= counts.current.loads) {
      setConnection('connected');
    } else {
      setConnection('waiting');
      timer.current = setTimeout(
        () => setConnection(counts.current.readies >= counts.current.loads ? 'connected' : 'silent'),
        SILENT_AFTER_MS
      );
    }
  };

  useEffect(() => {
    /** The page is on `state` now: what is told to it (the operations, Show me, the marks) is the part that belongs to it. */
    const arrive = (state: string) => {
      const changed = shownAt.current !== state;
      shownAt.current = state;
      setAddress(state);
      opener.arrived(state);
      if (changed) {
        setReport(EMPTY_REPORT);
        store.republish();
      }
    };
    const handlers: { [Type in PageToPanel['type']]?: (message: Extract<PageToPanel, { type: Type }>) => void } = {
      ready: ({ state }) => {
        ready.current = true;
        stepped.current.clear();
        sentState.current = null;
        counts.current.readies += 1;
        setReadies(counts.current.readies);
        opener.loaded();
        setReport(EMPTY_REPORT);
        shownAt.current = state ?? null;
        setAddress(shownAt.current);
        settle();
        store.republish();
      },
      navigated: ({ state }) => arrive(state),
      stateChanged: ({ state }) => arrive(state),
      opsApplied: ({ itemId, matched, missed }) =>
        setReport((last) => ({ ...last, ops: { ...last.ops, [itemId]: { matched, missed } } })),
      targetsFound: ({ target: selector, count }) =>
        setReport((last) => ({ ...last, found: { ...last.found, [selector]: count } }))
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) {
        return;
      }
      const message = fromPage(event.data);
      if (message) {
        (handlers[message.type] as ((message: PageToPanel) => void) | undefined)?.(message);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer.current);
      opener.stop();
    };
    // `settle` only reads refs and setters: the listener is made once per store.
  }, [store, opener]);

  // Show me, and an answer, take the frame to the state of the item: in place when the page handles it, by a reload when it does not.
  const open = (id: string, value?: string) => {
    const item = round.items.find((entry) => entry.id === id);
    setNotice('');
    const previewed = item?.options.some((option) => option.value === value && option.preview);
    if (item?.state && ready.current && !previewed) {
      opener.open(wishOf(live.current.target, item.state), shownAt.current);
    }
  };
  const latest = useRef(open);
  latest.current = open;
  const [api] = useState<ReviewStore>(() => ({
    ...store,
    show: (id) => {
      if (ready.current) {
        sendToPage(frameRef.current, origin.current, stepsOf(round, id, stepped.current));
      }
      const story = store.show(id);
      latest.current(id);
      return story;
    },
    answer: (id, value) => {
      store.answer(id, value);
      if (value !== NONE) {
        latest.current(id, value);
      }
    }
  }));

  // A preview `state` is an address query the page takes without a reload; taking the answer away returns the page to its own query.
  const wanted = preview?.state ?? null;
  useEffect(() => {
    if (!ready.current || wanted === sentState.current) {
      return;
    }
    sendToPage(frameRef.current, origin.current, [{ type: 'navigate', state: wanted ?? searchOf(target) }]);
    sentState.current = wanted;
  }, [wanted, readies, target]);

  return {
    store: api,
    snapshot,
    frameRef,
    frameSrc: preview?.url ? addressIn(target, preview.url) : (loaded ?? target),
    picture: preview?.image ? preview : null,
    report: scopedReport(round, target, address, raw),
    connection,
    address,
    notice,
    onFrameLoad: () => {
      counts.current.loads += 1;
      settle();
    }
  };
}
