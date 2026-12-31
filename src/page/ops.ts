import type { Op } from '../core/round-types';

import { find, runOp, type Board } from './ops-steps';

/** What `applyOps` did: nodes matched by all the operations, the selectors that matched none, and the undo of this item. */
export type Applied = { matched: number; missed: string[]; undo: () => void };

type Layer = { ops: readonly Op[]; matched: number; missed: string[] };
type Layers = { layers: Map<string, Layer>; undos: Array<() => void> };

const documents = new WeakMap<Document, Layers>();

const layersOf = (doc: Document): Layers => {
  let found = documents.get(doc);
  if (!found) {
    found = { layers: new Map(), undos: [] };
    documents.set(doc, found);
  }
  return found;
};

function undoAll(state: Layers): void {
  state.undos.reverse().forEach((undo) => undo());
  state.undos = [];
}

/**
 * A selector with a part that depends on where an element sits or what is around it, so an insertion alone can make it match. It is a
 * test of the text: a `+` or `~` inside an attribute value counts too.
 */
const STRUCTURAL = /[+~]|:(nth-|first-|last-|only-|has\b|empty\b)/i;

const isOurs = (board: Board, element: Element) => {
  for (let node: Node | null = element; node; node = node.parentNode) {
    if (board.made.has(node)) {
      return true;
    }
  }
  return false;
};

/**
 * What stands on the page now where a `replaceWith` took `node` off it. For the replaced element itself that is its replacement; for
 * an element inside a replaced one, what the selector matches (`now`) inside that replacement. Anything else left nothing behind.
 */
function standIns(node: Node, board: Board, now: () => Element[]): Element[] {
  let gone: Node | null = node;
  while (gone && !board.replaced.has(gone)) {
    gone = gone.parentNode;
  }
  if (!gone) {
    return [];
  }
  if (gone === node) {
    return (board.replaced.get(node) ?? [])
      .filter((made): made is Element => made.nodeType === 1)
      .flatMap((made) => (made.isConnected ? [made] : standIns(made, board, now)));
  }
  const roots = standIns(gone, board, now);
  return roots.length > 0 ? now().filter((element) => roots.some((root) => root.contains(element))) : roots;
}

/**
 * The elements an op acts on. A selector means what it matched on the page before the board touched it (`original`), and an element
 * an earlier op replaced is answered by what replaced it. Only when nothing is left of that (it matched nothing, or nothing stands
 * for what it matched) is it asked of the page as it is now, where the html the board made comes first.
 */
function targets(doc: Document, selector: string, original: Element[], board: Board): Element[] {
  const left = original.filter((element) => element.isConnected);
  if (left.length > 0 && left.length === original.length) {
    return left;
  }
  let found: Element[] | undefined;
  const now = () => (found ??= find(doc, selector));
  const replaced = original.filter((element) => !element.isConnected).flatMap((element) => standIns(element, board, now));
  const reached = replaced.length > 0 ? Array.from(new Set([...left, ...replaced])) : left;
  if (reached.length > 0) {
    return reached;
  }
  if (!board.changed) {
    return now();
  }
  const ours = now().filter((element) => isOurs(board, element));
  // An element of the page that matches by position only now does so because of what the board put there.
  return ours.length > 0 || STRUCTURAL.test(selector) ? ours : now();
}

/**
 * The page is the original DOM with every item's operations laid on it in the order the items were applied. Any change to the set
 * of items takes everything off (newest first) and lays what is left on again, so each undo restores the exact original whatever
 * order items leave in, and the later item wins where two items touch one value. Every selector is resolved while the page is still
 * the original, so what one op inserts does not shift what a later one means.
 */
function rebuild(doc: Document, state: Layers): void {
  undoAll(state);
  const resolved = Array.from(state.layers.values(), (layer) => ({
    layer,
    steps: layer.ops.map((op) => ({ op, original: find(doc, op.selector) }))
  }));
  const board: Board = { made: new Set(), replaced: new Map(), changed: false };
  for (const { layer, steps } of resolved) {
    const missed: string[] = [];
    let matched = 0;
    const undos = steps.map(({ op, original }) => {
      const step = runOp(doc, op, targets(doc, op.selector, original, board), board);
      matched += step.matched;
      if (step.matched === 0 && !missed.includes(op.selector)) {
        missed.push(op.selector);
      }
      return step.undo;
    });
    layer.matched = matched;
    layer.missed = missed;
    state.undos.push(() => undos.reverse().forEach((undo) => undo()));
  }
}

/** Takes away the operations of one item; an item that has none changes nothing. */
export function clearOps(doc: Document, itemId: string): void {
  const state = layersOf(doc);
  if (state.layers.delete(itemId)) {
    rebuild(doc, state);
  }
}

/** Takes away the operations of every item: the page is as it was before the first one. */
export function clearAllOps(doc: Document): void {
  const state = layersOf(doc);
  undoAll(state);
  state.layers.clear();
}

/** Whether any item has operations laid on the page. */
export const hasOps = (doc: Document): boolean => layersOf(doc).layers.size > 0;

/** What an item's operations did on the page now. */
export type Reapplied = { itemId: string; matched: number; missed: string[] };

/** What a person is told of a layer: which selectors found nothing, and whether the operations found anything at all. */
const told = (layer: Layer) => `${layer.missed.join('\u0000')}|${layer.matched > 0}`;

/**
 * The page changed its own markup: takes every item's operations off and lays them on again, on what the page has now. Returns the
 * items whose result changed in a way that is worth telling (a selector found nothing now, or finds something again).
 */
export function reapplyOps(doc: Document): Reapplied[] {
  const state = layersOf(doc);
  const before = new Map([...state.layers].map(([itemId, layer]) => [itemId, told(layer)]));
  if (before.size === 0) {
    return [];
  }
  rebuild(doc, state);
  return [...state.layers]
    .filter(([itemId, layer]) => told(layer) !== before.get(itemId))
    .map(([itemId, { matched, missed }]) => ({ itemId, matched, missed }));
}

/**
 * Applies the operations of an item, replacing the ones the same item applied before. A selector that matches nothing is listed in
 * `missed` and never throws; the other operations still apply. `undo` takes this item's operations away, unless a later call for the
 * same item has replaced them.
 */
export function applyOps(doc: Document, itemId: string, ops: readonly Op[]): Applied {
  const state = layersOf(doc);
  const layer: Layer = { ops, matched: 0, missed: [] };
  state.layers.delete(itemId);
  state.layers.set(itemId, layer);
  rebuild(doc, state);
  return {
    matched: layer.matched,
    missed: layer.missed,
    undo: () => {
      if (state.layers.get(itemId) === layer) {
        clearOps(doc, itemId);
      }
    }
  };
}
