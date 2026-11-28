import type { Wish } from '../core/scope';

/** How long the board waits for the page to say it handled a `navigate` before it loads the address itself. */
export const WAIT_MS = 400;

type Hooks = {
  /** Sends `navigate` to the page with the address to open. */
  navigate: (address: string) => void;
  /** Loads the address in the frame: a reload of the page. */
  load: (address: string) => void;
  /** Says something in the board's status line. */
  say: (text: string) => void;
};

/** `shown`: the page is on the state already. `waiting`: it was asked (or is being asked) and the board waits for it to arrive. */
export type Opening = 'shown' | 'waiting';

export type Opener = {
  open: (wish: Wish, frame: string | null) => Opening;
  /** The page says it is now at `frame` (navigated, stateChanged): a wait for a state it shows is over. */
  arrived: (frame: string) => void;
  /** A new document said ready: whatever was waited for is over, the page is where it loaded. */
  loaded: () => void;
  stop: () => void;
};

/**
 * Opens the state an item names. The page is asked to navigate in place; a page that handles it replies `navigated` within
 * `WAIT_MS` and nothing else happens. One that does not is sent to the address with a reload, and the status line says so.
 */
export function createOpener({ navigate, load, say }: Hooks): Opener {
  let pending: Wish | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    pending = null;
  };

  return {
    open: (wish, frame) => {
      if (wish.shows(frame)) {
        stop();
        return 'shown';
      }
      if (pending?.address === wish.address) {
        return 'waiting';
      }
      stop();
      pending = wish;
      navigate(wish.address);
      timer = setTimeout(() => {
        load(wish.address);
        say(`Opened ${wish.label} (the page does not handle navigation, so it reloaded)`);
      }, WAIT_MS);
      return 'waiting';
    },
    arrived: (frame) => {
      if (pending?.shows(frame)) {
        stop();
      }
    },
    loaded: stop,
    stop
  };
}
