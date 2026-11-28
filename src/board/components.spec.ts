// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const BOARD = import.meta.dirname;

/** The units of the board, and the units each may import (always through its index.ts). `shared` is the small kit and `i18n` the table of words that every unit may use. */
const DEPENDS: Record<string, string[]> = {
  stage: ['shared', 'i18n'],
  'item-card': ['shared', 'i18n'],
  'item-actions': ['shared', 'i18n'],
  sidebar: ['item-card', 'item-actions', 'round-actions', 'export-panel', 'layout', 'shared', 'i18n'],
  'overview-rail': ['shared', 'i18n'],
  'round-actions': ['shared', 'i18n', 'layout'],
  'export-panel': ['shared', 'i18n'],
  layout: ['i18n'],
  shared: [],
  i18n: []
};
const UNITS = Object.keys(DEPENDS);

const filesOf = (dir: string, test: (name: string) => boolean): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? filesOf(join(dir, entry.name), test) : test(entry.name) ? [join(dir, entry.name)] : []
      )
    : [];
const isSource = (name: string) => /\.tsx?$/.test(name) && !/\.spec\.tsx?$/.test(name);
const isSpec = (name: string) => /\.spec\.tsx?$/.test(name);
const sourcesOf = (unit: string) => filesOf(join(BOARD, unit), isSource);
const importsOf = (file: string): string[] =>
  [...readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']*)'/g)].map((match) => match[1]);
const unitOfPath = (path: string): string | undefined => {
  const parts = relative(BOARD, path).split(/[\\/]/);
  return UNITS.includes(parts[0]) ? parts[0] : undefined;
};
const classesIn = (text: string): string[] => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.(rb-[a-z0-9_-]+)/g)].map((m) => m[1]);
const classNamesUsedIn = (text: string): string[] => [...text.matchAll(/\brb-[a-z0-9]+(?:-[a-z0-9]+)*/g)].map((m) => m[0]);

describe('the board is made of units', () => {
  it('has the units, each with an index.ts as its public surface', () => {
    for (const unit of UNITS) {
      expect(existsSync(join(BOARD, unit, 'index.ts')), `${unit}/index.ts`).toBe(true);
    }
  });

  it('C1: a unit reaches another only through its index.ts, and none imports the board root (review-board, use-board)', () => {
    const bad: string[] = [];
    for (const unit of UNITS) {
      for (const file of sourcesOf(unit)) {
        for (const spec of importsOf(file)) {
          const target = resolve(dirname(file), spec);
          const targetUnit = unitOfPath(target);
          const name = relative(BOARD, target);
          if (/^(review-board|use-board)$/.test(name)) bad.push(`${relative(BOARD, file)} imports ${name}`);
          if (targetUnit && targetUnit !== unit && name !== targetUnit) bad.push(`${relative(BOARD, file)} imports the inside of ${name}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('C2: units depend only in the allowed direction', () => {
    const bad: string[] = [];
    for (const unit of UNITS) {
      for (const file of sourcesOf(unit)) {
        for (const spec of importsOf(file)) {
          const targetUnit = unitOfPath(resolve(dirname(file), spec));
          if (targetUnit && targetUnit !== unit && !DEPENDS[unit].includes(targetUnit)) {
            bad.push(`${unit} must not depend on ${targetUnit} (${relative(BOARD, file)})`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('C3: the stylesheet of a unit styles only classes its own markup uses, the shared kit, or the board root it sits in', () => {
    const shared = new Set(['rb-root', ...filesOf(join(BOARD, 'shared'), (n) => n.endsWith('.css')).flatMap((f) => classesIn(readFileSync(f, 'utf8')))]);
    const bad: string[] = [];
    for (const unit of UNITS) {
      const own = new Set(sourcesOf(unit).flatMap((f) => classNamesUsedIn(readFileSync(f, 'utf8'))));
      for (const css of filesOf(join(BOARD, unit), (n) => n.endsWith('.css'))) {
        for (const name of classesIn(readFileSync(css, 'utf8'))) {
          if (!own.has(name) && !shared.has(name)) bad.push(`${relative(BOARD, css)} styles .${name}, which ${unit} does not use`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('C4: a class that two units use is defined in the shared kit, not in one of them', () => {
    const usedBy = new Map<string, Set<string>>();
    for (const unit of UNITS.filter((u) => u !== 'shared')) {
      for (const file of sourcesOf(unit)) {
        for (const name of classNamesUsedIn(readFileSync(file, 'utf8'))) {
          usedBy.set(name, (usedBy.get(name) ?? new Set()).add(unit));
        }
      }
    }
    const shared = new Set(filesOf(join(BOARD, 'shared'), (n) => n.endsWith('.css')).flatMap((f) => classesIn(readFileSync(f, 'utf8'))));
    const styled = new Map<string, string>();
    for (const unit of UNITS.filter((u) => u !== 'shared')) {
      for (const css of filesOf(join(BOARD, unit), (n) => n.endsWith('.css'))) {
        for (const name of classesIn(readFileSync(css, 'utf8'))) styled.set(name, unit);
      }
    }
    const bad = [...usedBy]
      .filter(([name, units]) => units.size > 1 && styled.has(name) && !shared.has(name))
      .map(([name, units]) => `.${name} is used by ${[...units].join(' and ')} but styled in ${styled.get(name)}`);
    expect(bad).toEqual([]);
  });

  it('C5: the item card does not know the store or the stage; the stage does not know the item card', () => {
    const imports = (unit: string) => sourcesOf(unit).flatMap(importsOf);
    expect(imports('item-card').filter((spec) => /core\/store|stage/.test(spec))).toEqual([]);
    expect(imports('stage').filter((spec) => /item-card/.test(spec))).toEqual([]);
  });

  it('C6: review-board.tsx only composes: at most 120 lines', () => {
    expect(readFileSync(join(BOARD, 'review-board.tsx'), 'utf8').split('\n').length).toBeLessThanOrEqual(120);
  });

  it('C7: every unit has a spec that renders or runs it alone', () => {
    for (const unit of UNITS) {
      expect(filesOf(join(BOARD, unit), isSpec).length, `${unit} has a spec`).toBeGreaterThan(0);
    }
  });
});
