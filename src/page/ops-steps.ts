import type { Op } from '../core/round-types';

import { inertFragment, unsafeAttribute } from './ops-sanitize';

/** What one operation did: how many nodes it matched, and how to put every one of them back. */
export type Step = { matched: number; undo: () => void };

const NOTHING: Step = { matched: 0, undo: () => undefined };

/** What one rebuild has put on the page: the nodes it made, what took the place of each replaced element, and whether it changed. */
export type Board = { made: Set<Node>; replaced: Map<Node, ChildNode[]>; changed: boolean };

/** The elements a selector finds; a selector the browser rejects finds nothing. */
export function find(doc: Document, selector: string): Element[] {
  try {
    return Array.from(doc.querySelectorAll(selector));
  } catch {
    return [];
  }
}

/** A copy of the html of an op, noted as the board's own. */
function make(doc: Document, html: string, board: Board): ChildNode[] {
  const made = Array.from(doc.importNode(inertFragment(doc, html), true).childNodes);
  made.forEach((node) => board.made.add(node));
  board.changed = true;
  return made;
}

/** Whether a list of nodes (a `childNodes`) is exactly these nodes, in this order. */
const sameNodes = (list: NodeListOf<ChildNode>, nodes: readonly Node[]) =>
  list.length === nodes.length && nodes.every((node, at) => list[at] === node);

/**
 * Runs `change` on the attributes `names` of an element, and returns the undo. The undo gives an attribute back only while it still has
 * the value `change` left: one the page wrote since belongs to the page, and the exact original is still restored when it did not.
 */
function edit(element: Element, names: string[], change: () => void): () => void {
  const before = names.map((name) => element.getAttribute(name));
  change();
  const after = names.map((name) => element.getAttribute(name));
  return () => {
    names.forEach((name, at) => {
      if (element.getAttribute(name) !== after[at]) {
        return;
      }
      if (before[at] === null) {
        element.removeAttribute(name);
      } else {
        element.setAttribute(name, before[at]);
      }
    });
  };
}

const words = (value: string) => value.split(/\s+/).filter(Boolean);

/** Puts `order` back as the children of `parent`, moving only the nodes that are not already in place. */
function settle(parent: Node, order: readonly ChildNode[]): void {
  order.forEach((node, at) => {
    if (parent.childNodes[at] !== node) {
      parent.insertBefore(node, parent.childNodes[at] ?? null);
    }
  });
}

/** The number in an attribute, or `null` when it is missing or not a number. */
function numberOf(element: Element, name: string): number | null {
  const value = element.getAttribute(name);
  return value === null || value.trim() === '' || Number.isNaN(Number(value)) ? null : Number(value);
}

function reorder(elements: Element[], by: string, dir: 'asc' | 'desc'): Step {
  const parents = Array.from(new Set(elements.map((element) => element.parentNode))).filter(
    (parent): parent is ParentNode => parent !== null
  );
  const undos = parents.map((parent) => {
    const before = Array.from(parent.childNodes);
    const matched = before.filter((node) => elements.includes(node as Element));
    const sorted = [...matched].sort((a, b) => {
      const x = numberOf(a as Element, by);
      const y = numberOf(b as Element, by);
      if (x === null || y === null) {
        return x === y ? 0 : x === null ? 1 : -1;
      }
      return dir === 'asc' ? x - y : y - x;
    });
    let next = 0;
    settle(
      parent,
      before.map((node) => (matched.includes(node) ? sorted[next++] : node))
    );
    const placed = Array.from(parent.childNodes);
    // The order goes back only while the children are still as the sort left them (the page may have added or removed some since).
    return () => sameNodes(parent.childNodes, placed) && settle(parent, before);
  });
  return { matched: elements.length, undo: () => undos.reverse().forEach((undo) => undo()) };
}

/**
 * Adds one declaration to the end of the inline style by writing the attribute. A later declaration of the same importance wins, so
 * nothing the page wrote is edited, and the undo is a plain restore of the attribute (a write through the style object leaves an
 * empty `style=""` behind in Chromium even after the attribute is removed).
 */
function addStyle(element: Element, declaration: string): void {
  const current = (element.getAttribute('style') ?? '').trim();
  const glue = current === '' || current.endsWith(';') ? '' : ';';
  element.setAttribute('style', `${current}${glue} ${declaration}`.trim());
}

/** Whether the element is still not shown: the browser says `none` for the display, or this DOM does not know the value we set. */
const gone = (element: Element) => /^(none|revert)$/.test(getComputedStyle(element).display);

function reveal(element: Element): void {
  element.removeAttribute('hidden');
  if (gone(element)) {
    // `revert` drops the page's own rule and takes the browser's default display; `block` where a DOM does not know it.
    addStyle(element, 'display: revert !important;');
  }
  if (gone(element)) {
    addStyle(element, 'display: block !important;');
  }
}

/** Where `insert` puts the new nodes, relative to the element it found. */
const PLACE: Record<'before' | 'after' | 'prepend' | 'append', (element: Element, nodes: Node[]) => void> = {
  before: (element, nodes) => element.before(...nodes),
  after: (element, nodes) => element.after(...nodes),
  prepend: (element, nodes) => element.prepend(...nodes),
  append: (element, nodes) => element.append(...nodes)
};

/**
 * Runs one operation on the elements its selector means. Every change goes through a recorded undo, which restores attributes,
 * children and order as they were.
 */
export function runOp(doc: Document, op: Op, elements: Element[], board: Board): Step {
  if (elements.length === 0 || (op.op === 'setAttr' && unsafeAttribute(op.name, op.value))) {
    return NOTHING;
  }
  if (op.op === 'reorder') {
    return reorder(elements, op.by, op.dir);
  }
  const undos = elements.map((element): (() => void) => {
    switch (op.op) {
      case 'hide':
        return edit(element, ['style'], () => addStyle(element, 'display: none !important;'));
      case 'show':
        return edit(element, ['hidden', 'style'], () => reveal(element));
      case 'setText': {
        const children = Array.from(element.childNodes);
        element.textContent = op.text;
        const made = Array.from(element.childNodes);
        // The undo gives the children back only while the text is still ours: a page that rewrote them owns them now.
        return () => sameNodes(element.childNodes, made) && element.replaceChildren(...children);
      }
      case 'setAttr':
        return edit(element, [op.name], () => element.setAttribute(op.name, op.value));
      case 'addClass':
      case 'removeClass':
        return edit(element, ['class'], () =>
          element.classList[op.op === 'addClass' ? 'add' : 'remove'](...words(op.className))
        );
      case 'insert': {
        // Every match gets its own copy; the undo takes the copies away (they are ours, whatever the page did around them).
        const made = make(doc, op.html, board);
        PLACE[op.where](element, made);
        return () => made.forEach((node) => node.parentNode?.removeChild(node));
      }
      case 'replaceWith': {
        const parent = element.parentNode;
        const after = element.nextSibling;
        const made = make(doc, op.html, board);
        element.replaceWith(...made);
        board.replaced.set(element, made);
        return () => {
          // The original goes back only while what replaced it is still there: a page that re-rendered the place owns it now.
          const intact =
            made.length > 0 ? made.every((node) => node.parentNode === parent) : element.parentNode === null;
          made.forEach((node) => node.parentNode?.removeChild(node));
          if (intact) {
            parent?.insertBefore(element, after?.parentNode === parent ? after : null);
          }
        };
      }
      default:
        return () => undefined;
    }
  });
  return { matched: elements.length, undo: () => undos.reverse().forEach((undo) => undo()) };
}
