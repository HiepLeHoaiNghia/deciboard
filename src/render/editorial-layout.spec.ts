import { describe, expect, it } from 'vitest';
import { computeEditorialLayout } from './editorial-layout';
import { parseDiagramDsl } from './parser';

describe('Editorial Layout Engine (Geometry & Rules)', () => {
  it('computes 4px grid snapped coordinates and valid viewBox', () => {
    const parse = parseDiagramDsl('flow [LR]\nGateway -> Core');
    expect(parse.ok).toBe(true);
    if (!parse.ok) return;

    const layout = computeEditorialLayout(parse.ast);
    expect(layout.width % 4).toBe(0);
    expect(layout.height % 4).toBe(0);

    for (const node of layout.nodes) {
      expect(node.x % 4).toBe(0);
      expect(node.y % 4).toBe(0);
    }
  });

  it('renders orthogonal elbows with r=8 for off-axis nodes (Rule 1)', () => {
    // 2-level flow where child is below parent
    const parse = parseDiagramDsl(`
      flow [LR]
      A -> B
      A -> C
    `);
    expect(parse.ok).toBe(true);
    if (!parse.ok) return;

    const layout = computeEditorialLayout(parse.ast);
    const elbowEdges = layout.edges.filter((e) => e.pathD.includes('Q '));
    expect(elbowEdges.length).toBeGreaterThan(0);
    // Verifies path contains Q curve commands
    expect(elbowEdges[0].pathD).toMatch(/Q\s+\d+\s+\d+/);
  });

  it('places mask rect with label for connectors (Rule 2)', () => {
    const parse = parseDiagramDsl(`
      flow [LR]
      Client -> Server: API_CALL
    `);
    expect(parse.ok).toBe(true);
    if (!parse.ok) return;

    const layout = computeEditorialLayout(parse.ast);
    expect(layout.svg).toContain('API_CALL');
    // Verifies rect mask exists behind text
    expect(layout.svg).toMatch(/<rect\s+x="[^"]+"\s+y="[^"]+"\s+width="[^"]+"\s+height="20"/);
  });

  it('generates accessible inline SVG with role="img"', () => {
    const parse = parseDiagramDsl('flow [LR]\nA -> B');
    if (!parse.ok) return;

    const layout = computeEditorialLayout(parse.ast);
    expect(layout.svg).toContain('<svg');
    expect(layout.svg).toContain('role="img"');
    expect(layout.svg).toContain('marker id="arrow"');
  });

  it('handles cyclic graphs without crashing layout', () => {
    const parse = parseDiagramDsl(`
      flow [LR]
      A -> B
      B -> A
    `);
    expect(parse.ok).toBe(true);
    if (!parse.ok) return;

    expect(() => computeEditorialLayout(parse.ast)).not.toThrow();
  });

  const svgOf = (dsl: string, options: Parameters<typeof computeEditorialLayout>[1] = {}) => {
    const parse = parseDiagramDsl(dsl);
    if (!parse.ok) throw new Error(parse.error);
    return computeEditorialLayout(parse.ast, options).svg;
  };
  const dsl = 'flow [LR]\nClient -> Gateway: Bearer JWT\nGateway -> *[(Auth)]: Verify\nGateway -> Core: Forward Request';

  it('G1: no text in the diagram is smaller than 11 units, and the svg has no fixed maximum width', () => {
    const svg = svgOf(dsl, { highlightedNodeId: 'Core', highlightBadgeText: 'Decision A is about this' });
    const sizes = [...svg.matchAll(/font-size="([\d.]+)"/g)].map((match) => Number(match[1]));
    expect(sizes.length).toBeGreaterThan(5);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
    expect(svg).not.toContain('max-width');
  });

  it('G2: a marked node and a marked edge get a badge with +, − or ~ and a title that says the word; unmarked ones get none', () => {
    const plain = svgOf(dsl);
    expect(plain).not.toContain('deci-mark');
    const marked = svgOf(dsl, { markers: { nodes: { Core: 'added', Auth: 'removed' }, edges: { 'Client->Gateway': 'changed' } } });
    expect(marked.match(/class="deci-mark"/g)).toHaveLength(3);
    expect(marked).toContain('<title>added</title>');
    expect(marked).toContain('<title>removed</title>');
    expect(marked).toContain('<title>changed</title>');
    for (const symbol of ['+', '−', '~']) expect(marked).toContain(`>${symbol}</text>`);
  });
});

describe('ER entity with fields', () => {
  it('L20: the box grows with the fields, each field is its own line inside it, and a flow node keeps its size', () => {
    const parsed = parseDiagramDsl('er [LR]\nCustomer:\n  - id [bigint] [PK]\n  - name [varchar]\n  - default_address_id [bigint] [FK]\nOrder:\n  - id [bigint] [PK]\nCustomer 1--* Order: places');
    const flow = parseDiagramDsl('flow [LR]\nA -> B');
    expect(parsed.ok && flow.ok).toBe(true);
    if (!parsed.ok || !flow.ok) return;
    const layout = computeEditorialLayout(parsed.ast);
    const customer = layout.nodes.find((node) => node.id === 'Customer');
    expect(customer && customer.height).toBeGreaterThan(64 + 16);
    expect(customer && customer.width).toBeGreaterThanOrEqual(160);
    for (const field of ['id [bigint] [PK]', 'name [varchar]', 'default_address_id [bigint] [FK]']) {
      expect(layout.svg).toMatch(new RegExp(`<text [^>]*>${field.replace(/[[\]]/g, '\\$&')}</text>`));
    }
    expect(computeEditorialLayout(flow.ast).nodes.map((node) => [node.width, node.height])).toEqual([[160, 64], [160, 64]]);
  });
});

describe('edge labels in a left-to-right diagram', () => {
  it('L21: the gap between two columns holds the longest label that crosses it, and a short label keeps the default gap', () => {
    const label = 'GET /orders (expand=items,customer): one page, client picks shape';
    const long = parseDiagramDsl(`flow [LR]\nWeb -> API: ${label}`);
    const short = parseDiagramDsl('flow [LR]\nWeb -> API: ok');
    expect(long.ok && short.ok).toBe(true);
    if (!long.ok || !short.ok) return;
    const gap = (layout: ReturnType<typeof computeEditorialLayout>) => {
      const [web, api] = ['Web', 'API'].map((id) => layout.nodes.find((node) => node.id === id)!);
      return api.x - (web.x + web.width);
    };
    expect(gap(computeEditorialLayout(long.ast))).toBeGreaterThanOrEqual(label.length * 6);
    expect(gap(computeEditorialLayout(short.ast))).toBe(120);
  });
});
