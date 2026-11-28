import type { PreviewState } from './protocol';
import type { Item, Round } from './round-types';

/** A stand-in origin: the target may be a path or an absolute address, and only its path and search count. */
const BASE = 'http://review-board.invalid';

/** What an item's `state` asks of the page. */
export type Wish = {
  /** The address to open: the path and search the state resolves to against the target. */
  address: string;
  /** The state as the author wrote it, for the status line. */
  label: string;
  /** Whether a page at `frame` (its path and search) shows the state. A page that is not known shows nothing. */
  shows: (frame: string | null | undefined) => boolean;
};

/** `?state=thread` and `state=thread` change parameters; `/other.html?x=1` and `detail.html` name a page. */
const isQuery = (text: string) => text.startsWith('?') || /^[^/?#=&]+=/.test(text);

const sameValues = (a: string[], b: string[]) => a.length === b.length && a.every((value, at) => value === b[at]);

/** The address, the path it needs and the parameters it writes, for a state relative to a target. */
function resolve(target: string, state: string): { address: string; path: string; named: URLSearchParams } {
  const base = new URL(target, BASE);
  const text = state.trim();
  if (!isQuery(text)) {
    const url = new URL(text, base);
    return { address: `${url.pathname}${url.search}`, path: url.pathname, named: url.searchParams };
  }
  const named = new URLSearchParams(text.replace(/^\?/, '').split('#')[0]);
  const merged = new URLSearchParams(base.search);
  for (const key of new Set(named.keys())) {
    const values = named.getAll(key);
    if (values.length === 1 && merged.getAll(key).length === 1) {
      merged.set(key, values[0]);
    } else {
      merged.delete(key);
      values.forEach((value) => merged.append(key, value));
    }
  }
  const search = merged.toString();
  return { address: `${base.pathname}${search ? `?${search}` : ''}`, path: base.pathname, named };
}

/** The address a state opens, relative to the target: a query changes only the parameters it names, a path replaces the page. */
export const resolveState = (target: string, state: string): string => resolve(target, state).address;

/**
 * The state of an item as the board uses it. A page shows it when its path is the one asked for and every parameter the state
 * names has the value it names: a page may write its own address (other parameters, another order) and still be on the state.
 */
export function wishOf(target: string, state: string): Wish {
  const { address, path, named } = resolve(target, state);
  return {
    address,
    label: state.trim(),
    shows: (frame) => {
      if (!frame) {
        return false;
      }
      const at = new URL(frame, BASE);
      return (
        at.pathname === path &&
        [...new Set(named.keys())].every((key) => sameValues(at.searchParams.getAll(key), named.getAll(key)))
      );
    }
  };
}

/** Whether the item is about what the page shows: an item with no state is about whatever the page shows. */
export const inState = (item: Item, target: string, frame: string | null | undefined): boolean =>
  !item.state || wishOf(target, item.state).shows(frame);

/**
 * The state the page is told for the address it shows. The operations of an item of another state are emptied (the answer stays in the
 * board and comes back when the page arrives at that state), and Show me for such an item waits. The marks (Highlight, a change
 * request) are about where a component is used "on this screen", so they go to whatever the page shows.
 */
export function scopeOf(
  round: Round,
  state: PreviewState,
  target: string,
  frame: string | null | undefined
): PreviewState {
  const items = new Map(round.items.map((item) => [item.id, item]));
  const here = (id: string) => {
    const item = items.get(id);
    return !item || inState(item, target, frame);
  };
  return {
    ...state,
    ops: state.ops && Object.fromEntries(Object.entries(state.ops).map(([id, ops]) => [id, here(id) ? ops : []])),
    show: state.show && here(state.show.id) ? state.show : null
  };
}
