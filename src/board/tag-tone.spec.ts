import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { contrastRatio, MIN_RING, MIN_TEXT, parseColor } from '../core/contrast';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');
const items = read('item-card/item-card.css');
const sidebar = read('sidebar/sidebar.css');
const theme = read('theme.css');

/** The declarations of the one rule `.rb-tag { … }`. */
const tag = /^\.rb-tag\s*\{([^}]*)\}/m.exec(items)?.[1] ?? '';

/** `--rb-text: light-dark(#16191d, #eceef1);` as `{ light, dark }`. */
function pair(name: string) {
  const found = new RegExp(`${name}:\\s*light-dark\\((#[0-9a-f]{3,8}),\\s*(#[0-9a-f]{3,8})\\)`, 'i').exec(theme);
  if (!found) {
    throw new Error(`theme.css has no light-dark pair for ${name}`);
  }
  return { light: found[1], dark: found[2] };
}

const colour = (value: string) => {
  const parsed = parseColor(value);
  if (!parsed) {
    throw new Error(`cannot read ${value}`);
  }
  return { r: parsed.r, g: parsed.g, b: parsed.b };
};

describe('the tone of .rb-tag', () => {
  it('has a rule of its own', () => {
    expect(tag).not.toBe('');
  });

  it('is not the green of "ok": neither its text, its border nor its fill uses --rb-ok', () => {
    expect(tag).not.toMatch(/--rb-ok/);
  });

  it('is a thin border and the normal text colour, on no fill of its own', () => {
    expect(tag).toMatch(/color:\s*var\(--rb-text\)/);
    expect(tag).toMatch(/border:\s*1px solid var\(--rb-border\)/);
    expect(tag).toMatch(/background:\s*transparent/);
  });

  it('keeps the size and weight it had, so the option rows do not move', () => {
    expect(tag).toMatch(/font-size:\s*0\.85em/);
    expect(tag).toMatch(/font-weight:\s*700/);
  });

  it('leaves the other uses of the ok tone alone (the connected dot, the saved line, a done rail button)', () => {
    expect(read('stage/stage.css')).toMatch(/var\(--rb-ok\)/);
    expect(sidebar).toMatch(/\.rb-saved\[data-state='saved'\]\s*\{\s*color:\s*var\(--rb-ok\)/);
  });
});

describe('the contrast of .rb-tag, light and dark (core/contrast.ts)', () => {
  // The tag sits on the item (`--rb-bg`), or on the hover ground of its row (`--rb-surface-2`). Its words must read on all of them; its thin
  // border only frames the words (the words identify the tag), so 3:1 is asked of it on the item and the surface, where it normally sits
  const grounds = ['--rb-bg', '--rb-surface', '--rb-surface-2'];
  const framed = ['--rb-bg', '--rb-surface'];

  it.each(['light', 'dark'] as const)(
    'its text has %s 4.5:1 or more against every ground it sits on, and its border 3:1 on the item and the surface',
    (scheme) => {
      const text = colour(pair('--rb-text')[scheme]);
      const border = colour(pair('--rb-border')[scheme]);
      for (const ground of grounds) {
        expect(contrastRatio(text, colour(pair(ground)[scheme])), `text on ${ground}`).toBeGreaterThanOrEqual(MIN_TEXT);
      }
      for (const ground of framed) {
        expect(contrastRatio(border, colour(pair(ground)[scheme])), `border on ${ground}`).toBeGreaterThanOrEqual(
          MIN_RING
        );
      }
    }
  );
});
