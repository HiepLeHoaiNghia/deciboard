import { parseDiagramDsl } from './parser';
import type { DiagramEdge, DiagramNode } from './types';

export type Mark = 'added' | 'removed' | 'changed';

export type Comparison =
  | {
      ok: true;
      /** By node id: what B has or lacks compared with A. A node that is the same is not listed. */
      nodes: Record<string, Mark>;
      /** By `from->to`, the same. */
      edges: Record<string, Mark>;
      counts: { added: number; removed: number; changed: number };
    }
  | { ok: false; error: string; side: 'a' | 'b' };

export type Markers = { nodes: Record<string, Mark>; edges: Record<string, Mark> };

export const edgeKey = (edge: Pick<DiagramEdge, 'from' | 'to'>): string => `${edge.from}->${edge.to}`;

const sameNode = (a: DiagramNode, b: DiagramNode): boolean =>
  a.label === b.label && a.sublabel === b.sublabel && a.typeTag === b.typeTag && a.shape === b.shape;
const sameEdge = (a: DiagramEdge, b: DiagramEdge): boolean => a.label === b.label && Boolean(a.dashed) === Boolean(b.dashed) && Boolean(a.accent) === Boolean(b.accent);

function marksOf<T>(a: Map<string, T>, b: Map<string, T>, same: (x: T, y: T) => boolean): Record<string, Mark> {
  const marks: Record<string, Mark> = {};
  for (const [key, left] of a) {
    const right = b.get(key);
    if (right === undefined) marks[key] = 'removed';
    else if (!same(left, right)) marks[key] = 'changed';
  }
  for (const key of b.keys()) {
    if (!a.has(key)) marks[key] = 'added';
  }
  return marks;
}

/**
 * Compares the diagram of option A with the diagram of option B. Nodes are the same node when they have the same id, edges when they have
 * the same ends; the order of the lines does not matter. A node or edge only in B is `added`, only in A `removed`, in both but unlike
 * (label, sublabel, type tag or shape for a node; label or dashed for an edge) `changed`.
 */
export function compareDiagrams(a: string, b: string): Comparison {
  const left = parseDiagramDsl(a);
  if (!left.ok) return { ok: false, error: left.error, side: 'a' };
  const right = parseDiagramDsl(b);
  if (!right.ok) return { ok: false, error: right.error, side: 'b' };
  const nodes = marksOf(new Map(left.ast.nodes.map((n) => [n.id, n])), new Map(right.ast.nodes.map((n) => [n.id, n])), sameNode);
  const edges = marksOf(new Map(left.ast.edges.map((e) => [edgeKey(e), e])), new Map(right.ast.edges.map((e) => [edgeKey(e), e])), sameEdge);
  const counts = { added: 0, removed: 0, changed: 0 };
  for (const mark of [...Object.values(nodes), ...Object.values(edges)]) counts[mark] += 1;
  return { ok: true, nodes, edges, counts };
}

/** What each side shows: A the removed and changed, B the added and changed. */
export function markersFor(comparison: Extract<Comparison, { ok: true }>, side: 'a' | 'b'): Markers {
  const keep = (mark: Mark) => (side === 'a' ? mark !== 'added' : mark !== 'removed');
  const pick = (all: Record<string, Mark>) => Object.fromEntries(Object.entries(all).filter(([, mark]) => keep(mark)));
  return { nodes: pick(comparison.nodes), edges: pick(comparison.edges) };
}
