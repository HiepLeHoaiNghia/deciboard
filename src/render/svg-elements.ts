import { detectBrandGlyph } from './brand-icons';
import type { Markers, Mark } from './compare';
import type { ComputedLayout } from './editorial-layout';

const MARK_COLOR: Record<Mark, string> = { added: 'var(--rb-ok, currentColor)', removed: 'var(--rb-danger, currentColor)', changed: 'var(--rb-warn, currentColor)' };
const MARK_SYMBOL: Record<Mark, string> = { added: '+', removed: '−', changed: '~' };

const ENTITY: Record<string, string> = { '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Text for SVG markup. `&` stays as it is: the parser has already turned `<` and `>` into entities, and text must not be escaped twice. */
const safe = (text: string): string => text.replace(/[<>"']/g, (char) => ENTITY[char]);

/** A round badge with the symbol of a mark and its word as a title: the colour is never the only signal. */
const badge = (mark: Mark, x: number, y: number): string =>
  `<g class="deci-mark" data-mark="${mark}"><title>${mark}</title><circle cx="${x}" cy="${y}" r="10" fill="${MARK_COLOR[mark]}"/><text x="${x}" y="${y + 5}" fill="var(--rb-surface, canvas)" font-size="14" font-weight="700" font-family="system-ui, sans-serif" text-anchor="middle">${MARK_SYMBOL[mark]}</text></g>`;

/** Generates compliant, accessible, self-contained SVG using theme CSS variables & trace motion */
export function renderSvgString({
  width,
  height,
  nodes,
  edges,
  selectedNodeId,
  highlightedNodeId,
  highlightBadgeText,
  markers
}: {
  width: number;
  height: number;
  nodes: ComputedLayout['nodes'];
  edges: ComputedLayout['edges'];
  selectedNodeId?: string;
  highlightedNodeId?: string;
  highlightBadgeText?: string;
  markers?: Markers;
}): string {
  const stylesAndDefs = `
    <defs>
      <style>
        @keyframes deci-trace-anim {
          from { stroke-dashoffset: 20; }
          to { stroke-dashoffset: 0; }
        }
        .deci-trace-active {
          stroke-dasharray: 6 4 !important;
          animation: deci-trace-anim 1.2s linear infinite;
        }
      </style>
      <marker id="arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" fill="var(--rb-muted, currentColor)"/>
      </marker>
      <marker id="arrow-accent" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" fill="var(--rb-accent, currentColor)"/>
      </marker>
      <marker id="arrow-link" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" fill="var(--rb-accent, currentColor)"/>
      </marker>
    </defs>
  `;

  // Draw edges with Archify-style Trace Motion animation on active/accent paths
  const edgeElements = edges
    .map((e) => {
      const mark = markers?.edges[`${e.from}->${e.to}`];
      const isConnectedToSelected = selectedNodeId && (e.from === selectedNodeId || e.to === selectedNodeId);
      const isFocalEdge = e.accent || isConnectedToSelected;
      const stroke = mark ? MARK_COLOR[mark] : isFocalEdge ? 'var(--rb-accent, currentColor)' : e.link ? 'var(--rb-accent, currentColor)' : 'var(--rb-muted, currentColor)';
      const traceClass = isFocalEdge ? 'class="deci-trace-active"' : '';
      const dash = e.dashed && !isFocalEdge ? 'stroke-dasharray="5,4"' : '';
      const linePath = `<path d="${e.pathD}" fill="none" stroke="${stroke}" stroke-width="${isFocalEdge || mark ? '1.8' : '1.2'}" ${dash} ${traceClass} marker-end="url(#${e.markerId})"/>`;
      const markEl = mark && e.labelX !== undefined && e.labelY !== undefined ? badge(mark, e.labelX, e.labelY + 26) : '';
      let labelEl = '';
      if (e.label && e.labelX !== undefined && e.labelY !== undefined) {
        const textWidth = Math.max(e.label.length * 8 + 16, 36);
        labelEl = `
          <g>
            <rect x="${e.labelX - textWidth / 2}" y="${e.labelY - 14}" width="${textWidth}" height="20" rx="3" fill="var(--rb-surface, canvas)"/>
            <text x="${e.labelX}" y="${e.labelY}" fill="var(--rb-muted, currentColor)" font-size="11" font-weight="500" font-family="system-ui, sans-serif" text-anchor="middle" letter-spacing="0.02em">${safe(e.label)}</text>
          </g>
        `;
      }
      return `${linePath}\n${labelEl}\n${markEl}`;
    })
    .join('\n');

  // Draw nodes (rx=6, hairline border, type tag, font Geist/sans)
  const nodeElements = nodes
    .map((n) => {
      const isHighlighted = Boolean(
        highlightedNodeId &&
          (n.id.toLowerCase() === highlightedNodeId.toLowerCase() ||
            n.label.toLowerCase() === highlightedNodeId.toLowerCase())
      );
      const isSelected = selectedNodeId && selectedNodeId === n.id;
      const isFocal = n.focal || isSelected || isHighlighted;
      const nodeMark = markers?.nodes[n.id];
      const strokeColor = nodeMark ? MARK_COLOR[nodeMark] : isFocal ? 'var(--rb-accent, currentColor)' : 'var(--rb-line, currentColor)';
      const strokeWidth = isFocal || nodeMark ? '2' : '1';
      const bgColor = isFocal ? 'var(--rb-surface-2, transparent)' : 'var(--rb-surface, transparent)';

      const glyph = detectBrandGlyph(n.label, n.typeTag);
      const glyphHtml = glyph
        ? `<g transform="translate(${n.x + n.width - 16}, ${n.y + 14})" color="${isFocal ? 'var(--rb-accent, currentColor)' : 'var(--rb-muted, currentColor)'}">${glyph}</g>`
        : '';
      const tag = n.typeTag ? n.typeTag.toUpperCase() : '';
      const tagHtml = tag
        ? `<rect x="${n.x + 8}" y="${n.y + 5}" width="${tag.length * 7.5 + 14}" height="17" rx="2" fill="transparent" stroke="${isFocal ? 'var(--rb-accent, currentColor)' : 'var(--rb-line, currentColor)'}" stroke-width="0.8"/>
           <text x="${n.x + 8 + (tag.length * 7.5 + 14) / 2}" y="${n.y + 17}" fill="${isFocal ? 'var(--rb-accent, currentColor)' : 'var(--rb-muted, currentColor)'}" font-size="11" font-family="ui-monospace, monospace" text-anchor="middle" letter-spacing="0.04em">${safe(tag)}</text>`
        : '';

      const fields = n.sublabel?.split('\n') ?? [];
      const subHtml =
        fields.length > 1
          ? `<line x1="${n.x}" y1="${n.y + 36}" x2="${n.x + n.width}" y2="${n.y + 36}" stroke="var(--rb-line, currentColor)" stroke-width="1"/>${fields
              .map(
                (field, index) =>
                  `<text x="${n.x + 14}" y="${n.y + 56 + index * 16}" fill="var(--rb-muted, currentColor)" font-size="11" font-family="ui-monospace, monospace">${safe(field)}</text>`
              )
              .join('')}`
          : n.sublabel
            ? `<text x="${n.x + n.width / 2}" y="${n.y + n.height - 10}" fill="var(--rb-muted, currentColor)" font-size="11" font-family="ui-monospace, monospace" text-anchor="middle">${safe(n.sublabel)}</text>`
            : '';

      return `
        <g class="deci-node" data-node-id="${safe(n.id)}" style="cursor: pointer;">
          <!-- 1. Opaque paper mask -->
          <rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="6" fill="var(--rb-surface, canvas)"/>
          <!-- 2. Styled box -->
          <rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="6" fill="${bgColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/>
          <!-- 3. Type Tag / Brand Glyph -->
          ${tagHtml}
          ${glyphHtml}
          <!-- 4. Node Label -->
          <text x="${n.x + n.width / 2}" y="${n.y + (fields.length > 1 ? 24 : n.sublabel ? 30 : n.height / 2 + 5)}" fill="var(--rb-text, currentColor)" font-size="13" font-weight="600" font-family="system-ui, sans-serif" text-anchor="middle">${safe(n.label)}</text>
          ${subHtml}
          ${nodeMark ? badge(nodeMark, n.x + n.width - 2, n.y + 2) : ''}
          <!-- 5. Two-ring outline when Show me is active -->
          ${isHighlighted ? `
            <rect x="${n.x - 5}" y="${n.y - 5}" width="${n.width + 10}" height="${n.height + 10}" rx="10" fill="none" stroke="var(--rb-accent, currentColor)" stroke-width="2.2" stroke-dasharray="4 2"/>
            <g>
              <rect x="${n.x + n.width / 2 - 85}" y="${n.y - 26}" width="170" height="19" rx="3" fill="var(--rb-accent, currentColor)"/>
              <text x="${n.x + n.width / 2}" y="${n.y - 12}" fill="var(--rb-surface, currentColor)" font-size="11" font-weight="700" font-family="system-ui, sans-serif" text-anchor="middle">${safe(highlightBadgeText || 'Decision is about this')}</text>
            </g>
          ` : ''}
      `;
    })
    .join('\n');

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Deciboard Architecture Diagram" style="display: block; overflow: visible;">
      <rect width="100%" height="100%" fill="var(--rb-bg, transparent)"/>
      ${stylesAndDefs}
      ${edgeElements}
      ${nodeElements}
    </svg>
  `.trim();
}

