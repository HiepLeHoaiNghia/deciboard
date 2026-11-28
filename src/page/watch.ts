/** The most times a second the operations are laid on again; a page that asks for more is in a loop. */
export const REAPPLY_PER_SECOND = 10;

export type WatchOptions = {
  /** Lays the operations on again. It runs with the observer off, so what it writes is never seen as the page's change. */
  reapply: () => void;
  /** The parts of the document that are the script's own (the outline layer): a change in them is not the page's. */
  ignore: (node: Node) => boolean;
  warn?: (text: string) => void;
  now?: () => number;
  /** Runs `run` at the next frame (`requestAnimationFrame`); a test runs it by hand. */
  schedule?: (run: () => void) => void;
  perSecond?: number;
};

export type Watcher = {
  /** Starts watching, and arms it again when the loop guard had stopped it. */
  start: () => void;
  stop: () => void;
  /** The loop guard stopped it: the page changed its markup more often than `perSecond`. */
  readonly tripped: boolean;
};

/**
 * Watches a document for changes the page makes to its own nodes (children added or removed, anywhere), and calls `reapply` once per
 * frame however many there were. At most `perSecond` times in a second: a page that keeps changing is left alone, with one warning,
 * until `start` is called again.
 */
export function watchDom(doc: Document, options: WatchOptions): Watcher {
  const { reapply, ignore } = options;
  // eslint-disable-next-line no-console -- the one warning a page gets when it keeps changing; a test passes its own `warn`
  const warn = options.warn ?? ((text: string) => console.warn(text));
  const now = options.now ?? (() => performance.now());
  const schedule = options.schedule ?? ((callback: () => void) => void requestAnimationFrame(callback));
  const perSecond = options.perSecond ?? REAPPLY_PER_SECOND;

  const runs: number[] = [];
  let watching = false;
  let queued = false;
  let tripped = false;

  const isOwn = ({ target, addedNodes, removedNodes }: MutationRecord) => {
    const changed = [...Array.from(addedNodes), ...Array.from(removedNodes)];
    return ignore(target) || (changed.length > 0 && changed.every(ignore));
  };

  const observer = new MutationObserver((records) => {
    if (watching && !queued && !records.every(isOwn)) {
      queued = true;
      schedule(run);
    }
  });
  const observe = () => observer.observe(doc, { childList: true, subtree: true });

  function run(): void {
    queued = false;
    if (!watching) {
      return;
    }
    const at = now();
    while (runs.length > 0 && at - runs[0] >= 1000) {
      runs.shift();
    }
    if (runs.length >= perSecond) {
      tripped = true;
      watching = false;
      observer.disconnect();
      warn(
        `review-board: the page keeps changing its own markup (more than ${perSecond} times in a second), so the board stopped laying the operations on again. Answer again to try again.`
      );
      return;
    }
    runs.push(at);
    observer.disconnect();
    try {
      reapply();
    } finally {
      observe();
    }
  }

  return {
    start: () => {
      tripped = false;
      runs.length = 0;
      if (!watching) {
        watching = true;
        observe();
      }
    },
    stop: () => {
      watching = false;
      observer.disconnect();
    },
    get tripped() {
      return tripped;
    }
  };
}
