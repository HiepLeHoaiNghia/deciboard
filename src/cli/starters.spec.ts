// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { lintRound } from '../core/round-lint';
import { validateRound } from '../core/round-validate';
import { compareDiagrams } from '../render/compare';
import { parseDiagramDsl } from '../render/parser';

import { AGENTS_RULE, CLAUDE_RULE, CURSOR_MDC } from './enable';
import { EXAMPLE_ROUND } from './example';
import { run } from './run';
import { KINDS, starterJson, STARTERS } from './starters';

const make = () => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: { out: (text: string) => void out.push(text), err: (text: string) => void err.push(text), assets: { boardDir: tmpdir(), pageScript: null as string | null }, openBrowser: () => undefined }
  };
};

describe('the starter rounds', () => {
  it('S1: there is one for each kind', () => {
    expect([...KINDS]).toEqual(['architecture', 'database', 'ui']);
    expect(Object.keys(STARTERS).sort()).toEqual(['architecture', 'database', 'ui']);
  });

  it.each(KINDS)('S1: the %s starter is valid and the quality rules have nothing to say about it', (kind) => {
    const checked = validateRound(STARTERS[kind]);
    expect(checked.ok, kind).toBe(true);
    expect(checked.ok ? lintRound(checked.round) : [], kind).toEqual([]);
  });

  it.each(KINDS)('S1: the %s starter has two options, exactly one recommended, one short reason, and is of its own kind', (kind) => {
    const [item] = STARTERS[kind].items;
    expect(item.options).toHaveLength(2);
    expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
    expect(item.why?.length ?? 0).toBeGreaterThan(0);
    expect((item.why ?? '').length).toBeLessThanOrEqual(200);
    expect(item.kind).toBe(kind);
    expect(STARTERS[kind].items).toHaveLength(1);
  });

  it('S1: an architecture and a database starter have a diagram that draws; a ui starter names the place on the page and what each option does to it', () => {
    for (const kind of ['architecture', 'database'] as const) {
      const [item] = STARTERS[kind].items;
      expect(item.diagram, kind).toBeTruthy();
      expect(parseDiagramDsl(item.diagram ?? '').ok, kind).toBe(true);
    }
    const [ui] = STARTERS.ui.items;
    expect(ui.target).toBeTruthy();
    expect(ui.options.every((option) => (option.ops?.length ?? 0) > 0)).toBe(true);
  });

  it('S2: `example` with no argument prints the architecture starter, which is the one the rule files carry', async () => {
    const o = make();
    expect(await run(['example'], o.io)).toEqual({ code: 0 });
    expect(o.out.join('')).toBe(`${starterJson('architecture')}\n`);
    expect(JSON.parse(o.out.join(''))).toEqual(EXAMPLE_ROUND);
  });

  it.each(KINDS)('S2: `example %s` prints exactly that starter and exits 0 with nothing on stderr', async (kind) => {
    const o = make();
    expect(await run(['example', kind], o.io)).toEqual({ code: 0 });
    expect(o.out.join('')).toBe(`${starterJson(kind)}\n`);
    expect(JSON.parse(o.out.join(''))).toEqual(STARTERS[kind]);
    expect(o.err).toEqual([]);
  });

  it('S3: a kind that does not exist, or two arguments, exit 2 and name the kinds', async () => {
    for (const args of [['example', 'foo'], ['example', 'ui', 'database'], ['example', '--all']]) {
      const o = make();
      expect((await run(args, o.io)).code, args.join(' ')).toBe(2);
      expect(o.err.join(''), args.join(' ')).toContain('Usage: deciboard example [architecture|database|ui]');
    }
  });

  it('S4: no starter is about a topic of an evaluation scenario, so a measurement is not answered by the example', () => {
    const directory = join(import.meta.dirname, '../../eval/scenarios');
    const prompts = readdirSync(directory)
      .filter((name) => name.endsWith('.json'))
      .map((name) => (JSON.parse(readFileSync(join(directory, name), 'utf8')) as { prompt: string }).prompt.toLowerCase());
    for (const kind of KINDS) {
      const shown = starterJson(kind).toLowerCase();
      for (const word of ['order', 'address', 'button', 'colour', 'color', 'graphql', 'rest ', 'function name', 'sqlite', 'notes', 'fetchuser']) {
        expect(shown.includes(word), `${word} in the ${kind} starter`).toBe(false);
      }
      for (const prompt of prompts) {
        for (const word of ['pino', 'winston', 'audit', 'page title']) expect(prompt.includes(word), `${word} in a scenario prompt`).toBe(false);
      }
    }
  });

  it('S5: every rule file says to start from `example <kind>`, edit it, and then ask; the rule files still carry the architecture round', () => {
    for (const [name, rule] of [['CLAUDE', CLAUDE_RULE], ['AGENTS', AGENTS_RULE], ['Cursor', CURSOR_MDC]] as const) {
      expect(rule, name).toContain('deciboard example <architecture|database|ui>');
      expect(rule, name).toMatch(/edit/i);
      expect(rule, name).toContain('deciboard ask');
    }
    for (const rule of [CLAUDE_RULE, AGENTS_RULE]) expect(rule).toContain(starterJson('architecture'));
  });
});

describe('the diagrams of the options of a starter', () => {
  it('S11: an architecture and a database starter give two options a diagram that differs, so Compare options has something to mark', () => {
    for (const kind of ['architecture', 'database'] as const) {
      const [first, second] = STARTERS[kind].items[0].options;
      const comparison = compareDiagrams(first.diagram ?? '', second.diagram ?? '');
      expect(comparison.ok, kind).toBe(true);
      if (comparison.ok) expect(comparison.counts.added + comparison.counts.removed + comparison.counts.changed, kind).toBeGreaterThan(0);
    }
  });
});
