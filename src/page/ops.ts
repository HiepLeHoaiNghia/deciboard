import type { Op } from '../core/round-types';

import { runOp } from './ops-steps';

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
 * The page is the original DOM with every item's operations laid on it in the order the items were applied. Any change to the set
 * of items takes everything off (newest first) and lays what is left on again, so each undo restores the exact original whatever
 * order items leave in, and the later item wins where two items touch one value.
 */
function rebuild(doc: Document, state: Layers): void {
  undoAll(state);
  for (const layer of state.layers.values()) {
    const missed: string[] = [];
    let matched = 0;
    const undos = layer.ops.map((op) => {
      const step = runOp(doc, op);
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
