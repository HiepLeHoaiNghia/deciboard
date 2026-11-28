/** The one key the script writes in the page's `sessionStorage`: the scroll of the last page it left, and the address it was at. */
export const SCROLL_KEY = 'review-board:scroll';

/** After the load the page may still grow (drawn by script): the saved place is asked for again this often, for this long. */
const RETRY_EVERY = 100;
const RETRY_FOR = 1500;
/** A scroll that differs from the one the script set by more than this was the person's (browsers scroll in fractions at some zoom). */
const MOVED = 1;

type Saved = { address: string; x: number; y: number };

export type ScrollKeeper = { destroy: () => void };

/** The address the page shows, as the board compares it: path and search, never the hash (a link to a heading is the same page). */
const addressOf = (win: Window) => `${win.location.pathname}${win.location.search}`;

function storageOf(win: Window): Storage | null {
  try {
    return win.sessionStorage;
  } catch {
    return null;
  }
}

function read(win: Window): Saved | null {
  try {
    const value: unknown = JSON.parse(storageOf(win)?.getItem(SCROLL_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null || !('address' in value) || !('x' in value) || !('y' in value)) {
      return null;
    }
    const { address, x, y } = value;
    return typeof address === 'string' && typeof x === 'number' && typeof y === 'number' && Number.isFinite(x + y)
      ? { address, x, y }
      : null;
  } catch {
    return null;
  }
}

/** A page at the top keeps no record: the next load must not be moved at all (it may carry a `#hash` of its own). */
function save(win: Window): void {
  try {
    const [x, y] = [Math.round(win.scrollX), Math.round(win.scrollY)];
    if (x === 0 && y === 0) {
      storageOf(win)?.removeItem(SCROLL_KEY);
    } else {
      storageOf(win)?.setItem(SCROLL_KEY, JSON.stringify({ address: addressOf(win), x, y }));
    }
  } catch {
    // A blocked storage only means the next load starts at the top.
  }
}

/**
 * Keeps the scroll of the page over a reload. When the page is hidden (a reload, a new address) its scroll goes to `sessionStorage`
 * with the address; when the script starts on the same address after the load, the page is put back there, clamped to what the page
 * can scroll now (it may be shorter). Another address is left alone, so a state the board opens is never moved to the scroll of
 * another one. The person scrolling ends the restore at once, so a late draw never drags the page back.
 */
export function keepScroll(win: Window = window): ScrollKeeper {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const restore = () => {
    const wanted = read(win);
    if (!wanted || wanted.address !== addressOf(win)) {
      return;
    }
    const root = win.document.documentElement;
    let applied: { x: number; y: number } | null = null;
    let waited = 0;
    const step = () => {
      if (applied && (Math.abs(win.scrollX - applied.x) > MOVED || Math.abs(win.scrollY - applied.y) > MOVED)) {
        return;
      }
      const maxX = Math.max(0, root.scrollWidth - (root.clientWidth || win.innerWidth));
      const maxY = Math.max(0, root.scrollHeight - (root.clientHeight || win.innerHeight));
      const [x, y] = [Math.min(wanted.x, maxX), Math.min(wanted.y, maxY)];
      win.scrollTo(x, y);
      applied = { x: win.scrollX, y: win.scrollY };
      if ((x === wanted.x && y === wanted.y) || waited >= RETRY_FOR) {
        return;
      }
      waited += RETRY_EVERY;
      timer = setTimeout(step, RETRY_EVERY);
    };
    step();
  };

  const onHide = () => save(win);
  win.addEventListener('pagehide', onHide);
  if (win.document.readyState === 'complete') {
    restore();
  } else {
    win.addEventListener('load', restore, { once: true });
  }

  return {
    destroy: () => {
      clearTimeout(timer);
      win.removeEventListener('pagehide', onHide);
      win.removeEventListener('load', restore);
    }
  };
}
