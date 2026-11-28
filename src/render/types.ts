export type NodeShape = 'rect' | 'round' | 'diamond' | 'db';

export interface DiagramNode {
  id: string;
  label: string;
  sublabel?: string;
  typeTag?: string;
  shape: NodeShape;
  focal: boolean; // 1-2 focal nodes max (Coral accent)
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  accent?: boolean;
  link?: boolean;
}

export interface DiagramGroup {
  name: string;
  members: string[];
}

export interface DiagramAST {
  type: 'flow' | 'er' | 'sequence';
  direction: 'LR' | 'TB';
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  groups?: DiagramGroup[];
  warnings?: string[];
}

export type ParseResult =
  | { ok: true; ast: DiagramAST }
  | { ok: false; error: string; line?: number; fix?: string };
