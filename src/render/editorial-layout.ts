import type { Markers } from './compare';
import { renderSvgString } from './svg-elements';
import type { DiagramAST, DiagramEdge, DiagramNode } from './types';

export interface LayoutOptions {
  selectedNodeId?: string;
  highlightedNodeId?: string;
  highlightBadgeText?: string;
  /** Nodes and edges to mark as added, removed or changed (compare mode). */
  markers?: Markers;
}

export interface ComputedLayout {
  width: number;
  height: number;
  nodes: (DiagramNode & { x: number; y: number; width: number; height: number })[];
  edges: (DiagramEdge & {
    pathD: string;
    labelX?: number;
    labelY?: number;
    markerId: string;
  })[];
  svg: string;
}

const snap4 = (n: number): number => Math.round(n / 4) * 4;

const FIELD_LINE = 16;

/** A node whose sublabel has several lines (the fields of an ER entity) grows to hold one line per field; any other node keeps its size. */
function sizeOf(node: DiagramNode, nodeWidth: number, nodeHeight: number): { node: DiagramNode; width: number; height: number; multi: boolean } {
  const lines = node.sublabel?.split('\n') ?? [];
  if (lines.length < 2) return { node, width: nodeWidth, height: node.shape === 'db' ? nodeHeight + 16 : nodeHeight, multi: false };
  const longest = Math.max(node.label.length * 8, ...lines.map((line) => line.length * 6.8));
  return { node, width: Math.max(nodeWidth, snap4(longest + 28)), height: snap4(44 + lines.length * FIELD_LINE + 12), multi: true };
}

/** The text of an edge label is about 6.4 px per character at 11 px; the gap between two columns must hold the longest label that crosses it. */
const labelSpace = (label: string | undefined): number => (label ? label.length * 6.4 + 28 : 0);

/** Computes layout geometry and renders SVG conforming to diagram-design Editorial rules */
export function computeEditorialLayout(ast: DiagramAST, options: LayoutOptions = {}): ComputedLayout {
  const nodeWidth = 160;
  const nodeHeight = 64;
  const hGap = 120;
  const vGap = 64;

  // Topological sorting / rank layers for layout
  const ranks = computeRanks(ast.nodes, ast.edges);
  const maxRank = Math.max(...Array.from(ranks.values()), 0);
  const gapAfter = (rank: number): number =>
    Math.max(hGap, snap4(Math.max(0, ...ast.edges.filter((edge) => ranks.get(edge.from) === rank).map((edge) => labelSpace(edge.label)))));

  // Group nodes by rank
  const nodesByRank = new Map<number, DiagramNode[]>();
  for (const node of ast.nodes) {
    const r = ranks.get(node.id) || 0;
    if (!nodesByRank.has(r)) nodesByRank.set(r, []);
    nodesByRank.get(r)!.push(node);
  }

  // Calculate coordinates on 4px grid
  const positionedNodes: (DiagramNode & { x: number; y: number; width: number; height: number })[] = [];
  const nodeMap = new Map<string, typeof positionedNodes[0]>();

  const isLR = ast.direction === 'LR';
  let totalWidth = 32;
  let totalHeight = 32;

  if (isLR) {
    let currentX = 32;
    for (let r = 0; r <= maxRank; r++) {
      const col = (nodesByRank.get(r) || []).map((node) => sizeOf(node, nodeWidth, nodeHeight));
      const colHeight = col.reduce((sum, item) => sum + (item.multi ? item.height : nodeHeight), 0) + Math.max(0, col.length - 1) * vGap;
      totalHeight = Math.max(totalHeight, colHeight + 64);

      let currentY = 32;
      for (const { node, width, height } of col) {
        const computed = { ...node, x: snap4(currentX), y: snap4(currentY), width, height };
        positionedNodes.push(computed);
        nodeMap.set(node.id, computed);
        currentY += computed.height + vGap;
      }
      currentX += Math.max(nodeWidth, ...col.map((item) => item.width)) + gapAfter(r);
    }
    totalWidth = Math.max(totalWidth, currentX + 32);
  } else {
    // Top to Bottom layout
    let currentY = 32;
    for (let r = 0; r <= maxRank; r++) {
      const row = (nodesByRank.get(r) || []).map((node) => sizeOf(node, nodeWidth, nodeHeight));
      const rowWidth = row.reduce((sum, item) => sum + item.width, 0) + Math.max(0, row.length - 1) * hGap;
      totalWidth = Math.max(totalWidth, rowWidth + 64);

      let currentX = 32;
      for (const { node, width, height } of row) {
        const computed = { ...node, x: snap4(currentX), y: snap4(currentY), width, height };
        positionedNodes.push(computed);
        nodeMap.set(node.id, computed);
        currentX += computed.width + hGap;
      }
      currentY += Math.max(nodeHeight, ...row.map((item) => (item.multi ? item.height : nodeHeight))) + vGap;
    }
    totalHeight = Math.max(totalHeight, currentY + 32);
  }

  // Compute connectors (orthogonal elbows with r=8)
  const computedEdges: ComputedLayout['edges'] = [];

  for (const edge of ast.edges) {
    const from = nodeMap.get(edge.from);
    const to = nodeMap.get(edge.to);
    if (!from || !to) continue;

    let startX: number, startY: number, endX: number, endY: number;

    if (isLR) {
      startX = from.x + from.width;
      startY = from.y + from.height / 2;
      endX = to.x;
      endY = to.y + to.height / 2;
    } else {
      startX = from.x + from.width / 2;
      startY = from.y + from.height;
      endX = to.x + to.width / 2;
      endY = to.y;
    }

    let pathD: string;
    let labelX: number | undefined;
    let labelY: number | undefined;

    if (Math.abs(startY - endY) < 2) {
      pathD = `M ${startX} ${startY} L ${endX} ${endY}`;
      labelX = (startX + endX) / 2;
      labelY = startY - 10;
    } else {
      const r = 8;
      const midX = snap4((startX + endX) / 2);
      const dy = endY > startY ? 1 : -1;

      pathD = `M ${startX} ${startY} L ${midX - r} ${startY} Q ${midX} ${startY} ${midX} ${startY + r * dy} L ${midX} ${endY - r * dy} Q ${midX} ${endY} ${midX + r} ${endY} L ${endX} ${endY}`;
      labelX = midX;
      labelY = (startY + endY) / 2 - 8;
    }

    let markerId = 'arrow';
    if (edge.accent || from.focal || to.focal) markerId = 'arrow-accent';
    else if (edge.link) markerId = 'arrow-link';

    computedEdges.push({
      ...edge,
      pathD,
      labelX,
      labelY,
      markerId
    });
  }

  // Generate SVG string
  const svg = renderSvgString({
    width: totalWidth,
    height: totalHeight,
    nodes: positionedNodes,
    edges: computedEdges,
    selectedNodeId: options.selectedNodeId,
    highlightedNodeId: options.highlightedNodeId,
    highlightBadgeText: options.highlightBadgeText,
    markers: options.markers
  });

  return {
    width: totalWidth,
    height: totalHeight,
    nodes: positionedNodes,
    edges: computedEdges,
    svg
  };
}

/** Computes node ranks (layers) via Kahn topological BFS */
function computeRanks(nodes: DiagramNode[], edges: DiagramEdge[]): Map<string, number> {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }

  for (const e of edges) {
    if (inDegree.has(e.to) && adj.has(e.from)) {
      inDegree.set(e.to, inDegree.get(e.to)! + 1);
      adj.get(e.from)!.push(e.to);
    }
  }

  const queue: string[] = [];
  const ranks = new Map<string, number>();

  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(id);
      ranks.set(id, 0);
    }
  }

  let processed = 0;
  while (queue.length > 0 && processed < nodes.length * 2) {
    const curr = queue.shift()!;
    processed++;
    const currentRank = ranks.get(curr) || 0;

    for (const neighbor of adj.get(curr) || []) {
      const nextRank = Math.max(ranks.get(neighbor) || 0, currentRank + 1);
      ranks.set(neighbor, nextRank);
      inDegree.set(neighbor, inDegree.get(neighbor)! - 1);
      if (inDegree.get(neighbor)! <= 0) {
        queue.push(neighbor);
      }
    }
  }

  for (const n of nodes) {
    if (!ranks.has(n.id)) ranks.set(n.id, 0);
  }

  return ranks;
}
