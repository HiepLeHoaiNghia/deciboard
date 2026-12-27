import { VERSION } from '../cli/version'; // plan-exempt — one-line version fix. living-docs-exempt — no user-facing behavior to document
import { fromBoard, type PageToPanel, type PanelToPage, toPanel } from '../core/messages';
import { findAll, LAYER } from '../core/overlay-measure';

import { applyOps, clearAllOps, clearOps, hasOps, reapplyOps } from './ops';
import { createOutliner, type Outliner } from './outline';
import { keepScroll } from './scroll';
import { runSteps } from './steps'; // plan-exempt — a small part of issue 15. living-docs-exempt — docs/item-steps.md
import { watchDom } from './watch';

export type { Outliner } from './outline';
export { VERSION };

/** The one name the script leaves on `window`. */
export type PageBoard = { readonly version: string; destroy: () => void };

const EFFECT_EVENT = 'review-board:effect';
const NAVIGATE_EVENT = 'review-board:navigate';
const SEARCH_EVERY = 100;
const SEARCH_TRIES = 30;

/** The origin of the board that frames this page, where the browser says it (`ancestorOrigins`: Chrome, Safari); `*` where it does not (Firefox). */
const boardOrigin = (): string => window.location.ancestorOrigins?.[0] ?? '*';

const reply = (message: PageToPanel) => window.parent.postMessage(toPanel(message), boardOrigin());

/** The address the page shows, as the board compares it: path and search. */
const stateOf = () => `${location.pathname}${location.search}`;

/** The query string a `navigate` state names: `?view=a`, or `view=a` without the mark, or `` for none. */
const searchOf = (state: string) => (state.trim() === '' ? '' : state.startsWith('?') ? state : `?${state}`);

/** Where a `navigate` goes: a path (`/ui/work/index.html?state=thread`) as it is, anything else as the search of this page. */
const addressOf = (state: string) => {
  const url = state.startsWith('/') ? new URL(state, location.href) : null;
  return `${url ? url.pathname : location.pathname}${url ? url.search : searchOf(state)}${location.hash}`;
};

const isOwn = (node: Node) => node instanceof Element && node.closest(`[${LAYER}]`) !== null;

/**
 * Starts listening for the panel. Messages count only when they come from the parent window and carry the channel marker; the
 * page is never reloaded. Started twice, it starts once. The outliner is the part that draws, a seam for a test.
 */
export function startPage(outliner: Outliner = createOutliner()): PageBoard {
  const existing = (window as { __reviewBoard?: PageBoard }).__reviewBoard;
  if (existing) {
    outliner.destroy();
    return existing;
  }

  const active = new Set<string>();
  const supported = new Set<string>();
  let search = 0;
  /** The steps being done now, or `null`: the messages that act on the page wait for them, so the operations land on the state the steps made. */
  let pending: Promise<void> | null = null;
  const after =
    <Message>(act: (message: Message) => void) =>
    (message: Message): void => {
      if (pending) {
        void pending.then(() => act(message));
      } else {
        act(message);
      }
    };

  const stopSearch = () => {
    window.clearInterval(search);
    search = 0;
  };

  /** The page changes its own markup: the operations go on again, and the panel hears of an item that found nothing or found it again. */
  const watcher = watchDom(document, {
    reapply: () => reapplyOps(document).forEach((result) => reply({ type: 'opsApplied', ...result })),
    ignore: isOwn
  });

  /** Tier 2: tells the page's own code. A listener that handles the key says so with `preventDefault()` or `detail.handled`. */
  const dispatchEffect = (key: string, value: string | null): boolean => {
    const event = new CustomEvent(EFFECT_EVENT, { cancelable: true, detail: { key, value, handled: false } });
    document.dispatchEvent(event);
    return event.defaultPrevented || event.detail.handled === true;
  };

  const show = (target: string, label: string, pulse: boolean, accent?: string) => {
    if (pulse) {
      stopSearch();
    }
    const count = outliner.show(target, label, pulse, accent);
    reply({ type: 'targetsFound', target, count });
    if (pulse && count === 0) {
      // The target may be drawn a moment later (a state just opened): look again for a few seconds, and say when it is found.
      let tries = 0;
      search = window.setInterval(() => {
        tries += 1;
        const found = outliner.show(target, label, pulse, accent);
        if (found > 0) {
          reply({ type: 'targetsFound', target, count: found });
        }
        if (found > 0 || tries >= SEARCH_TRIES) {
          stopSearch();
        }
      }, SEARCH_EVERY);
    }
  };

  /**
   * The address changes at once, the page's own code is told, and a listener that handles it (`preventDefault()` or `detail.handled`)
   * makes the page say `navigated`. A page nobody handled is put back on the address it had: the board then loads the address itself.
   */
  const navigate = (state: string) => {
    const before = `${location.pathname}${location.search}${location.hash}`;
    history.replaceState(history.state, '', addressOf(state));
    const event = new CustomEvent(NAVIGATE_EVENT, {
      cancelable: true,
      detail: { state, search: location.search, handled: false }
    });
    document.dispatchEvent(event);
    if (event.defaultPrevented || event.detail.handled === true) {
      reply({ type: 'navigated', state: stateOf() });
      reply({ type: 'stateChanged', state: stateOf() });
    } else {
      history.replaceState(history.state, '', before);
    }
  };

  const handlers: { [Type in PanelToPage['type']]: (message: Extract<PanelToPage, { type: Type }>) => void } = {
    show: after((message) => show(message.target, message.label, message.pulse, message.accent)),
    setEffect: ({ key, value }) => {
      if (value === null) {
        active.delete(key);
      } else {
        active.add(key);
      }
      if (dispatchEffect(key, value)) {
        supported.add(key);
      }
      reply({ type: 'effectsSupported', keys: [...supported].sort() });
    },
    navigate: ({ state }) => navigate(state),
    runSteps: ({ steps }) => {
      const done = (pending ?? Promise.resolve()).then(() => runSteps(document, steps, isOwn));
      pending = done;
      void done.then(() => {
        if (pending === done) {
          pending = null;
        }
      });
    },
    applyOps: after(({ itemId, ops }) => {
      const { matched, missed } = applyOps(document, itemId, ops);
      watcher.start();
      reply({ type: 'opsApplied', itemId, matched, missed });
    }),
    clearOps: after(({ itemId }) => {
      clearOps(document, itemId);
      if (!hasOps(document)) {
        watcher.stop();
      }
    }),
    probe: after(({ selectors }) => reply({ type: 'probed', found: selectors.map((selector) => ({ selector, count: findAll(selector).length })) })),
    clear: () => {
      stopSearch();
      outliner.clear();
      for (const key of active) {
        dispatchEffect(key, null);
      }
      active.clear();
    }
  };

  const onMessage = (event: MessageEvent) => {
    if (event.source !== window.parent || (boardOrigin() !== '*' && event.origin !== boardOrigin())) {
      return;
    }
    const message = fromBoard(event.data);
    if (message) {
      (handlers[message.type] as (message: PanelToPage) => void)(message);
    }
  };
  window.addEventListener('message', onMessage);

  const scroll = keepScroll(window);

  const onPopState = () => reply({ type: 'stateChanged', state: stateOf() });
  window.addEventListener('popstate', onPopState);

  const announce = () => reply({ type: 'ready', state: stateOf() });
  if (document.readyState === 'complete') {
    announce();
  } else {
    window.addEventListener('load', announce, { once: true });
  }

  const board: PageBoard = {
    version: VERSION,
    destroy: () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('load', announce);
      scroll.destroy();
      stopSearch();
      watcher.stop();
      clearAllOps(document);
      outliner.destroy();
      for (const key of active) {
        dispatchEffect(key, null);
      }
      active.clear();
      delete (window as { __reviewBoard?: PageBoard }).__reviewBoard;
    }
  };
  Object.defineProperty(window, '__reviewBoard', { value: board, configurable: true });
  return board;
}
