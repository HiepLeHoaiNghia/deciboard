import type { DiagramEdge, DiagramGroup, DiagramNode, NodeShape, ParseResult } from './types';

const MAX_NODES = 15;
const MAX_LABEL_LENGTH = 60;

/**
 * What a label may not carry: a script element, a lone script tag, `javascript:` and three event handlers. Applied until nothing changes:
 * one removal can leave another made of the pieces around it (`javajavascript:script:`, `<scr<script>ipt>`), which one pass lets through.
 */
const UNSAFE: readonly RegExp[] = [
  /<script\b[^<]*(?:(?!<\/script\b)<[^<]*)*<\/script[^>]*>/gi,
  /<\/?script\b[^>]*>?/gi,
  /javascript\s*:/gi,
  /\bon(?:load|error|click)\s*=/gi
];

/** Sanitize input strings against XSS / injection attacks (Red Team RT-1). What is left has no `<` or `>`: they become entities. */
export function sanitizeText(input: string): string {
  let text = input || '';
  for (let before = ''; before !== text; ) {
    before = text;
    for (const pattern of UNSAFE) text = text.replace(pattern, '');
  }
  return text.replace(/[<>]/g, (char) => (char === '<' ? '&lt;' : '&gt;')).trim(); // plan-exempt — CodeQL alerts on main. living-docs-exempt — no behaviour a doc describes
}

/** Parses concise Semantic DSL text into an AST (supporting flow and er diagrams) */
export function parseDiagramDsl(rawText: string): ParseResult {
  try {
    if (!rawText || !rawText.trim()) {
      return { ok: false, error: 'Empty diagram DSL input.', fix: 'Provide a flow or er diagram syntax, e.g. "flow [LR]"' };
    }

    const lines = rawText.split('\n').map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));
    if (lines.length === 0) {
      return { ok: false, error: 'Diagram has no executable lines.' };
    }

    // Header line detection: flow [LR] or er [TB]
    let type: 'flow' | 'er' | 'sequence' = 'flow';
    let direction: 'LR' | 'TB' = 'LR';
    let startIndex = 0;

    const firstLine = lines[0].toLowerCase();
    if (firstLine.startsWith('flow') || firstLine.startsWith('er') || firstLine.startsWith('sequence')) {
      if (firstLine.startsWith('er')) type = 'er';
      else if (firstLine.startsWith('sequence')) type = 'sequence';
      else type = 'flow';

      if (firstLine.includes('tb')) direction = 'TB';
      else direction = 'LR';

      startIndex = 1;
    }

    const nodesMap = new Map<string, DiagramNode>();
    const edges: DiagramEdge[] = [];
    const groups: DiagramGroup[] = [];
    const warnings: string[] = [];

    let currentEntity: DiagramNode | null = null;

    for (let i = startIndex; i < lines.length; i++) {
      // Line processing
      const rawLine = lines[i];

      // Red Team RT-3: Complexity check on number of nodes
      if (nodesMap.size >= MAX_NODES) {
        warnings.push(`Complexity limit reached: maximum ${MAX_NODES} nodes supported per diagram.`);
        break;
      }

      // Group syntax: group Name: NodeA, NodeB
      const groupMatch = rawLine.match(/^group\s+([^:]+)[:：]\s*(.+)$/i);
      if (groupMatch) {
        const groupName = sanitizeText(groupMatch[1]);
        const members = groupMatch[2].split(/[,，]/).map((s) => sanitizeText(s)).filter(Boolean);
        groups.push({ name: groupName, members });
        continue;
      }

      // ER Diagram Field syntax (indented or prefixed with -): - id [uuid] [PK]
      if (type === 'er' && currentEntity && (rawLine.startsWith('-') || rawLine.startsWith('  '))) {
        const fieldText = sanitizeText(rawLine.replace(/^[-\s]+/, ''));
        const existingSub = currentEntity.sublabel ? `${currentEntity.sublabel}\n${fieldText}` : fieldText;
        currentEntity.sublabel = existingSub;
        continue;
      }

      // ER Entity Definition: EntityName or EntityName:
      if (type === 'er' && !rawLine.includes('->') && !rawLine.includes('=>') && !rawLine.includes('--')) {
        const entityName = sanitizeText(rawLine.replace(/[:：]$/, ''));
        if (entityName) {
          const node: DiagramNode = {
            id: entityName,
            label: entityName.length > MAX_LABEL_LENGTH ? `${entityName.slice(0, MAX_LABEL_LENGTH)}...` : entityName,
            shape: 'db',
            focal: false
          };
          nodesMap.set(entityName, node);
          currentEntity = node;
          continue;
        }
      }

      // Flow Connector syntax: A -> B: label, A --> B (dashed), A => B (accent: drawn in the accent colour and animated) or A 1--* B: label
      const arrowMatch = rawLine.match(/^(.*?)\s*(=>|-->|->|\*--\*|1--\*|\*--1|1--1|--)\s*(.*?)(?:[:：]\s*(.*))?$/);
      if (arrowMatch) {
        const leftRaw = arrowMatch[1];
        const arrow = arrowMatch[2];
        const rightRaw = arrowMatch[3];
        const edgeLabel = sanitizeText(arrowMatch[4] || '');

        const fromList = parseNodeSpecs(leftRaw, nodesMap);
        const toList = parseNodeSpecs(rightRaw, nodesMap);

        for (const fromId of fromList) {
          for (const toId of toList) {
            edges.push({
              from: fromId,
              to: toId,
              label: edgeLabel.length > MAX_LABEL_LENGTH ? `${edgeLabel.slice(0, MAX_LABEL_LENGTH)}...` : edgeLabel,
              dashed: arrow === '-->' || arrow.includes('--'),
              ...(arrow === '=>' ? { accent: true } : {}),
              link: arrow.includes('http') || edgeLabel.toLowerCase().includes('http')
            });
          }
        }
        continue;
      }

      // Standalone node line: *NodeA or [Database]
      if (!rawLine.includes('->') && !rawLine.includes('=>')) {
        parseNodeSpecs(rawLine, nodesMap);
      }
    }

    if (nodesMap.size === 0) {
      return {
        ok: false,
        error: 'No valid diagram nodes found in DSL.',
        fix: 'Define at least one node or link like: "A -> B: label"'
      };
    }

    return {
      ok: true,
      ast: {
        type,
        direction,
        nodes: Array.from(nodesMap.values()),
        edges,
        groups: groups.length > 0 ? groups : undefined,
        warnings: warnings.length > 0 ? warnings : undefined
      }
    };
  } catch (err: unknown) {
    // Red Team RT-4: Fuzzing resilience — never throw uncaught exceptions
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Malformed DSL syntax: ${msg}`, fix: 'Verify syntax matches "flow [LR]" and "NodeA -> NodeB: label"' };
  }
}

/** Parses node tokens like *NodeName, [(Database)], {Decision} */
function parseNodeSpecs(raw: string, nodesMap: Map<string, DiagramNode>): string[] {
  // Support fan-out with & (e.g. A & B -> C)
  const parts = raw.split(/\s*&\s*/).map((s) => s.trim()).filter(Boolean);
  const ids: string[] = [];

  for (const part of parts) {
    let clean = part;
    let focal = false;
    let shape: NodeShape = 'rect';
    let sublabel: string | undefined;
    let typeTag: string | undefined;

    // Focal highlight: *Node
    if (clean.startsWith('*')) {
      focal = true;
      clean = clean.slice(1).trim();
    }

    // Bracket shapes:
    // [(DB)] -> db
    if (clean.startsWith('[(') && clean.endsWith(')]')) {
      shape = 'db';
      typeTag = 'DB';
      clean = clean.slice(2, -2).trim();
    } else if (clean.startsWith('{') && clean.endsWith('}')) {
      shape = 'diamond';
      typeTag = 'CHOICE';
      clean = clean.slice(1, -1).trim();
    } else if (clean.startsWith('(') && clean.endsWith(')')) {
      shape = 'round';
      clean = clean.slice(1, -1).trim();
    } else if (clean.startsWith('[') && clean.endsWith(']')) {
      shape = 'rect';
      clean = clean.slice(1, -1).trim();
    }
    // Node with tag: Name[Tag]
    const tagMatch = clean.match(/^([^\[]+)\[([^\]]+)\]$/);
    if (tagMatch) {
      clean = tagMatch[1].trim();
      typeTag = sanitizeText(tagMatch[2].trim());
    }
    // Node with sublabel: Name(Sublabel)
    const parenMatch = clean.match(/^([^(]+)\(([^)]+)\)$/);
    if (parenMatch) {
      clean = parenMatch[1].trim();
      sublabel = sanitizeText(parenMatch[2].trim());
    }

    // Sublabel syntax: Label: sublabel
    if (clean.includes(':')) {
      const idx = clean.indexOf(':');
      sublabel = sanitizeText(clean.slice(idx + 1).trim());
      clean = clean.slice(0, idx).trim();
    }

    clean = sanitizeText(clean);
    if (!clean) continue;

    // Truncate length if needed
    if (clean.length > MAX_LABEL_LENGTH) {
      clean = `${clean.slice(0, MAX_LABEL_LENGTH)}...`;
    }

    const id = clean;
    if (!nodesMap.has(id)) {
      nodesMap.set(id, {
        id,
        label: clean,
        sublabel,
        typeTag,
        shape,
        focal
      });
    } else {
      const existing = nodesMap.get(id)!;
      if (focal) existing.focal = true;
      if (shape !== 'rect') existing.shape = shape;
      if (typeTag && !existing.typeTag) existing.typeTag = typeTag;
      if (sublabel && !existing.sublabel) existing.sublabel = sublabel;
    }
    ids.push(id);
  }

  return ids;
}
