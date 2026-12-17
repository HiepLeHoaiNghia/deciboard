import { describe, expect, it } from 'vitest';
import { parseDiagramDsl, sanitizeText } from './parser';

describe('DSL Parser — Happy Paths', () => {
  it('parses basic flow with connectors and labels', () => {
    const dsl = `
      flow [LR]
      Gateway -> Auth: Verify JWT
      Gateway -> Core: Forward Request
    `;
    const res = parseDiagramDsl(dsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.ast.type).toBe('flow');
    expect(res.ast.direction).toBe('LR');
    expect(res.ast.nodes.length).toBe(3);
    expect(res.ast.edges.length).toBe(2);
    expect(res.ast.edges[0].label).toBe('Verify JWT');
  });

  it('parses fan-out connectors with ampersand', () => {
    const dsl = `
      flow [TB]
      A -> B & C
    `;
    const res = parseDiagramDsl(dsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.ast.edges.length).toBe(2);
    expect(res.ast.edges.map((e) => e.to)).toEqual(['B', 'C']);
  });

  it('parses shapes and focal marks', () => {
    const dsl = `
      *FocalNode -> [(PostgresDB)]
      FocalNode -> {CheckAuth}
    `;
    const res = parseDiagramDsl(dsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const focal = res.ast.nodes.find((n) => n.id === 'FocalNode');
    expect(focal?.focal).toBe(true);

    const db = res.ast.nodes.find((n) => n.id === 'PostgresDB');
    expect(db?.shape).toBe('db');
    expect(db?.typeTag).toBe('DB');

    const choice = res.ast.nodes.find((n) => n.id === 'CheckAuth');
    expect(choice?.shape).toBe('diamond');
  });

  it('parses => as an accent edge: solid, not a link, and the other arrows stay as they were', () => {
    const res = parseDiagramDsl('flow [LR]\nA => B: hot path\nB -> C\nC --> D');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const [hot, plain, dashed] = res.ast.edges;
    expect(hot).toMatchObject({ from: 'A', to: 'B', label: 'hot path', accent: true, dashed: false });
    expect(plain.accent).toBeUndefined();
    expect(dashed).toMatchObject({ dashed: true });
    expect(dashed.accent).toBeUndefined();
  });

  it('=> works with fan-out, and a => inside a label of a -> edge is only text', () => {
    const res = parseDiagramDsl('flow [LR]\nA => B & C\nD -> E: maps a => b');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.ast.edges.map((edge) => [edge.to, Boolean(edge.accent)])).toEqual([['B', true], ['C', true], ['E', false]]);
    expect(res.ast.edges[2].label).toBe('maps a =&gt; b');
  });

  it('parses ER diagram with fields and relationships', () => {
    const dsl = `
      er [LR]
      User:
        - id [uuid] [PK]
        - email [varchar]
      Order:
        - id [uuid] [PK]
        - user_id [uuid] [FK]
      User 1--* Order: places
    `;
    const res = parseDiagramDsl(dsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.ast.type).toBe('er');
    expect(res.ast.nodes.length).toBe(2);
    expect(res.ast.nodes[0].shape).toBe('db');
    expect(res.ast.nodes[0].sublabel).toContain('id [uuid] [PK]');
    expect(res.ast.edges.length).toBe(1);
    expect(res.ast.edges[0].label).toBe('places');
  });
});

describe('Red Team Adversarial Tests (RT-1 to RT-4)', () => {
  it('RT-1: sanitizes XSS scripts and event handlers', () => {
    const malicious = '<script>alert("xss")</script><svg onload="steal()">Node</svg>';
    const cleaned = sanitizeText(malicious);
    expect(cleaned).not.toContain('<script>');
    expect(cleaned).not.toContain('onload');
    expect(cleaned).toContain('Node');

    const dsl = `
      flow [LR]
      <script>hack()</script>NodeA -> NodeB: <b onclick="hack()">Label</b>
    `;
    const res = parseDiagramDsl(dsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.ast.nodes.some((n) => n.label.includes('<script>'))).toBe(false);
    expect(res.ast.edges[0].label).not.toContain('onclick');
  });

  it('RT-1b: a pattern rebuilt from the pieces a removal leaves is removed too, and so is a script tag with a space in its end tag', () => {
    for (const evasion of ['javajavascript:script:alert(1)', '<scr<script>ipt>alert(1)</scr</script>ipt>', 'a<script>x</script >b', '<script src=x', 'oonloadnload=steal()']) {
      const cleaned = sanitizeText(evasion);
      expect(cleaned, evasion).not.toMatch(/javascript\s*:|<|>|\bonload\s*=/i);
    }
    expect(sanitizeText('a<script>x</script >b')).toBe('ab');
    expect(sanitizeText('A -> B: a < b and b > c')).toBe('A -&gt; B: a &lt; b and b &gt; c'); // plan-exempt — CodeQL alerts on main. living-docs-exempt — spec
  });

  it('RT-2: breaks cyclic loops without infinite recursion', () => {
    const startTime = performance.now();
    const cyclicDsl = `
      flow [LR]
      A -> B
      B -> C
      C -> A
      A -> D
    `;
    const res = parseDiagramDsl(cyclicDsl);
    const duration = performance.now() - startTime;

    expect(res.ok).toBe(true);
    expect(duration).toBeLessThan(50); // finishes under 50ms
  });

  it('RT-3: enforces complexity caps (max nodes and label length)', () => {
    let bigDsl = 'flow [LR]\n';
    for (let i = 0; i < 30; i++) {
      bigDsl += `Node${i} -> Node${i + 1}\n`;
    }

    const res = parseDiagramDsl(bigDsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.ast.nodes.length).toBeLessThanOrEqual(16);
    expect(res.ast.warnings).toBeDefined();

    // Long label truncation
    const longName = 'A'.repeat(120);
    const longDsl = `flow [LR]\n${longName} -> B`;
    const resLong = parseDiagramDsl(longDsl);
    expect(resLong.ok).toBe(true);
    if (!resLong.ok) return;

    expect(resLong.ast.nodes[0].label.length).toBeLessThanOrEqual(63);
  });

  it('RT-4: handles malformed DSL gracefully without crashing', () => {
    const fuzzed = [
      '',
      '   ',
      '%%%$$$^^^',
      'flow without nodes',
      'A ->',
      '-> B',
      '{unclosed bracket',
      '[(missing paren]',
      '123\x00\x01\x02binary'
    ];

    for (const text of fuzzed) {
      expect(() => {
        const res = parseDiagramDsl(text);
        if (!res.ok) {
          expect(typeof res.error).toBe('string');
        }
      }).not.toThrow();
    }
  });
});

describe('ER cardinality 1--1', () => {
  it('P20: "Customer 1--1 Address: default" joins the two entities and makes no phantom entity', () => {
    const parsed = parseDiagramDsl('er [LR]\nCustomer:\n  - id [bigint] [PK]\nAddress:\n  - id [bigint] [PK]\nCustomer 1--1 Address: default');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.ast.nodes.map((node) => node.id).sort()).toEqual(['Address', 'Customer']);
    expect(parsed.ast.edges).toEqual([expect.objectContaining({ from: 'Customer', to: 'Address', label: 'default' })]);
  });
});
