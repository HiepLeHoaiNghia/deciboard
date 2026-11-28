import { useEffect, useMemo, useRef, useState } from 'react';

import type { Markers } from './compare';
import { computeEditorialLayout } from './editorial-layout';
import { fitScale } from './fit';
import { parseDiagramDsl } from './parser';

export interface EditorialDiagramProps {
  dsl?: string;
  onNodeClick?: (nodeId: string) => void;
  selectedNodeId?: string;
  highlightedNodeId?: string;
  highlightBadgeText?: string;
  /** Nodes and edges to mark as added, removed or changed (compare mode). */
  markers?: Markers;
  /** The smallest scale the diagram is drawn at; 1 unless given (the compare view gives {@link COMPARE_MIN_FIT}). */
  minFit?: number;
}
/**
 * Editorial Diagram component:
 * Translates compact DSL from Agent into an interactive SVG layout conforming to diagram-design
 * with Archify-inspired Pan/Zoom controls and Trace Motion animation. The diagram is enlarged to fill its frame (never drawn smaller
 * than it was made, so its labels stay readable: when it does not fit, it is panned).
 */
export function EditorialDiagram({
  dsl,
  onNodeClick,
  selectedNodeId,
  highlightedNodeId,
  highlightBadgeText,
  markers,
  minFit = 1
}: EditorialDiagramProps) {
  const [scale, setScale] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [startPos, setStartPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const parsed = useMemo(() => {
    if (!dsl || !dsl.trim()) return null;
    return parseDiagramDsl(dsl);
  }, [dsl]);

  const layout = useMemo(() => {
    if (!parsed || !parsed.ok) return null;
    return computeEditorialLayout(parsed.ast, { selectedNodeId, highlightedNodeId, highlightBadgeText, markers });
  }, [parsed, selectedNodeId, highlightedNodeId, highlightBadgeText, markers]);

  // The frame the diagram has to fill: measured, and measured again when it changes size.
  const framed = layout !== null;
  useEffect(() => {
    const element = frameRef.current;
    if (!framed || !element || typeof ResizeObserver === 'undefined') return undefined;
    const watcher = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setFrame((last) => (last && last.width === width && last.height === height ? last : { width, height }));
    });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [framed]);

  if (!dsl || !dsl.trim()) {
    return null;
  }

  // Red Team RT-4: Graceful error fallback box (No white screen)
  if (!parsed || !parsed.ok) {
    return (
      <div
        className="deci-diagram-error"
        style={{
          padding: '12px 16px',
          margin: '12px 0',
          borderRadius: 'var(--rb-radius, 6px)',
          background: 'var(--rb-surface-2, transparent)',
          border: '1px solid var(--rb-warn, currentColor)',
          color: 'var(--rb-warn, currentColor)',
          fontSize: '13px',
          fontFamily: 'var(--rb-font, sans-serif)'
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: '4px' }}>⚠️ Diagram Syntax Notice</div>
        <div>{parsed?.error}</div>
        {parsed?.fix && (
          <div style={{ marginTop: '6px', fontSize: '12px', opacity: 0.85 }}>
            <strong>Suggested fix:</strong> {parsed.fix}
          </div>
        )}
      </div>
    );
  }

  if (!layout) {
    return null;
  }

  // Never below `minFit` (1:1 unless the compare view says otherwise): a label made 11 units tall is drawn at least 11 px tall.
  const k = Math.max(minFit, fitScale(frame, { width: layout.width, height: layout.height }, minFit) * scale);
  const offsetX = frame ? Math.max(0, (frame.width - layout.width * k) / 2) : 0;

  const btnStyle = {
    padding: '3px 8px',
    fontSize: '12px',
    borderRadius: 'var(--rb-radius, 4px)',
    border: '1px solid var(--rb-line, currentColor)',
    background: 'var(--rb-surface, transparent)',
    color: 'var(--rb-text, currentColor)',
    cursor: 'pointer'
  };

  return (
    <div
      className="deci-diagram-container"
      data-testid="editorial-diagram"
      style={{
        position: 'relative',
        display: 'flex',
        flex: '1 1 0',
        flexDirection: 'column',
        minHeight: 0,
        margin: '14px 0',
        padding: '14px',
        borderRadius: 'var(--rb-radius, 6px)',
        border: '1px solid var(--rb-line, currentColor)',
        background: 'var(--rb-surface, transparent)',
        overflow: 'hidden'
      }}
    >
      {/* Archify-style Pan/Zoom Controls */}
      <div
        className="deci-diagram-toolbar"
        style={{
          display: 'flex',
          gap: '6px',
          justifyContent: 'flex-end',
          marginBottom: '8px',
          userSelect: 'none'
        }}
      >
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => setScale((s) => Math.min(s + 0.2, 2.4))}
          style={btnStyle}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => setScale((s) => Math.max(s - 0.2, 0.5))}
          style={btnStyle}
        >
          -
        </button>
        <button
          type="button"
          aria-label="Reset zoom"
          onClick={() => {
            setScale(1);
            setPan({ x: 0, y: 0 });
          }}
          style={btnStyle}
        >
          ⟲
        </button>
      </div>

      {/* The frame the diagram fills; inside it the interactive viewport with drag-to-pan & node selection */}
      <div ref={frameRef} className="deci-diagram-frame" style={{ flex: '1 1 0', minHeight: 0, overflow: 'hidden', position: 'relative' }}>
        <div
          className="deci-diagram-viewport"
          style={{
            width: layout.width,
            height: layout.height,
            // Centered while the scaled diagram is narrower than its frame, left-aligned (and panned) when it is wider.
            transform: `translate(${pan.x + offsetX}px, ${pan.y}px) scale(${k})`,
            transformOrigin: 'top left',
            cursor: isDragging ? 'grabbing' : 'default',
            transition: isDragging ? 'none' : 'transform 0.12s ease-out'
          }}
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('.deci-node')) return;
            setIsDragging(true);
            setStartPos({ x: e.clientX - pan.x, y: e.clientY - pan.y });
          }}
          onMouseMove={(e) => {
            if (!isDragging) return;
            setPan({ x: e.clientX - startPos.x, y: e.clientY - startPos.y });
          }}
          onMouseUp={() => setIsDragging(false)}
          onMouseLeave={() => setIsDragging(false)}
          onClick={(e) => {
            const target = (e.target as HTMLElement).closest('.deci-node');
            if (target && onNodeClick) {
              const nodeId = target.getAttribute('data-node-id');
              if (nodeId) onNodeClick(nodeId);
            }
          }}
          dangerouslySetInnerHTML={{ __html: layout.svg }}
        />
      </div>
    </div>
  );
}
