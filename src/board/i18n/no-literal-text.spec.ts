// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const board = join(__dirname, '..');
/** The page that starts the board runs before there is a round, so before there is a language. */
const BEFORE_A_ROUND = new Set(['main.tsx']);

const components = () =>
  (readdirSync(board, { recursive: true }) as string[])
    .filter((path) => path.endsWith('.tsx') && !path.endsWith('.spec.tsx') && !BEFORE_A_ROUND.has(path))
    .sort();

/** The code of a file without its comments, so a sentence in a comment is not read as text of the interface. */
const codeOf = (path: string) =>
  readFileSync(join(board, path), 'utf8')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/=>/g, '=@')
    .replace(/\/>/g, '/@');

describe('the words of the interface', () => {
  it('H1: no component writes a sentence between its tags', () => {
    const found: string[] = [];
    for (const path of components()) {
      for (const match of codeOf(path).matchAll(/>([^<>{}=;()]*[A-Za-z]{2,}[^<>{}=;()]*)</g)) {
        const text = match[1].trim();
        if (text !== '') found.push(`${path}: ${text}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('H1: no component gives a label, a title, a placeholder or an alt text as a string', () => {
    const found: string[] = [];
    for (const path of components()) {
      for (const match of codeOf(path).matchAll(/\b(aria-label|title|placeholder|alt)=(?:'([^']*[A-Za-z][^']*)'|"([^"]*[A-Za-z][^"]*)")/g)) {
        found.push(`${path}: ${match[1]}=${match[2] ?? match[3]}`);
      }
    }
    expect(found).toEqual([]);
  });
});
