import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = `${import.meta.dirname}/`;

const sources = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return sources(path);
    }
    return /\.(ts|tsx|js|mjs|css)$/.test(entry.name) && !/\.spec\./.test(entry.name) ? [path] : [];
  });

const HEX = '[0-9a-fA-F]';
const COLOUR_LITERAL = new RegExp(
  `(?<![&\\w])#(?:${HEX}{8}|${HEX}{6}|${HEX}{3,4})\\b|\\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\\(`
);

/** Every module a file loads: `from 'x'`, a bare `import 'x'`, `import('x')`, `require('x')`. */
const importsOf = (file: string): string[] =>
  [...readFileSync(file, 'utf8').matchAll(/(?:from|import|require)\s*\(?\s*'([^']+)'/g)].map((match) => match[1]);

describe('the review-board sources', () => {
  const files = sources(root);
  const named = files.map((file) => [file.slice(root.length).replaceAll('\\', '/'), file]);

  it('has sources to check', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(named)('%s has at most 250 lines', (_name, file) => {
    expect(readFileSync(file, 'utf8').split('\n').length).toBeLessThanOrEqual(250);
  });

  // Two files hold colour values
  // `core/outline-colors.ts`, the colours of the outline drawn on the page under review (white, near-black, the default accent). Those are
  // a contract, not styling: the page script and the Storybook adapter cannot read the board's variables, and `outline-style.spec.ts`
  // tests their contrast. Everything else names a colour only through a variable.
  const COLOUR_FILES = ['board/theme.css', 'core/outline-colors.ts'];
  it.each(named.filter(([name]) => !COLOUR_FILES.includes(name)))('%s has no colour literal', (_name, file) => {
    expect(COLOUR_LITERAL.exec(readFileSync(file, 'utf8'))?.[0]).toBeUndefined();
  });

  it('core/outline-colors.ts holds only colour constants: no function, no import', () => {
    const source = readFileSync(`${root}core/outline-colors.ts`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(source).not.toMatch(/\bimport\b|=>|\bfunction\b/);
  });

  it('board/theme.css holds only the variables block: custom properties and the color-scheme switch', () => {
    const css = readFileSync(`${root}board/theme.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const declarations = [...css.matchAll(/^\s*([\w-]+)\s*:/gm)].map((match) => match[1]);
    expect(declarations.filter((name) => !name.startsWith('--rb-') && name !== 'color-scheme')).toEqual([]);
  });

  // The core is the part another package or a page can take unchanged: no Storybook, no React, no import of packages/web, no
  // import of any other package. Only its own files and `zod` (a fixture may also reach `round-types` one folder up).
  it.each(named.filter(([name]) => name.startsWith('core/')))(
    '%s (core) imports no Storybook, no React, nothing of packages/web: only files of core and zod',
    (name, file) => {
      const allowed = (target: string) =>
        target === 'zod' ||
        target.startsWith('./') ||
        (name.startsWith('core/fixtures/') && /^\.\.\/[\w-]+$/.test(target));
      expect(importsOf(file).filter((target) => !allowed(target))).toEqual([]);
    }
  );

  it('the public entry loads only from ./core/ and ./board/ (the node host and the command are not in it)', () => {
    const entry = `${root}index.ts`;
    expect(importsOf(entry).filter((target) => !/^\.\/(core|board)\//.test(target))).toEqual([]);
  });
});
