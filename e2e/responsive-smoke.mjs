// node e2e/responsive-smoke.mjs   (needs `pnpm run build`)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-responsive-'));
const base = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
const target = await startTestTarget();
const browser = await chromium.launch({ headless: true });

/** Runs `body(boardUrl)` against a board for `round`, then stops it. */
async function session(name, round, body) {
  const file = join(work, `${name}.round.json`);
  writeFileSync(file, JSON.stringify(round));
  const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), file, target.url);
  try {
    await body(boardUrl);
  } finally {
    child.kill('SIGINT');
  }
}

const open = async (url, width, height) => {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  return page;
};
const sideways = (page) => page.evaluate(() => ({ page: document.documentElement.scrollWidth - document.documentElement.clientWidth, root: (document.querySelector('.rb-root')?.scrollWidth ?? 0) - (document.querySelector('.rb-root')?.clientWidth ?? 0) }));
const bodySize = (page) => page.evaluate(() => Number.parseFloat(getComputedStyle(document.querySelector('.rb-item')).fontSize));

async function finish() {
  await browser.close();
  target.server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nResponsive smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  await session('en', base, async (url) => {
    // J1: at 820 px the board is a column; nothing scrolls sideways, closed or open, at every text size.
    const page = await open(url, 820, 1000);
    await page.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d) => (d.open = true)));
    const toggle = page.getByRole('button', { name: 'Show page' });
    check(await toggle.isVisible(), '820: the page is behind a toggle, closed at first');
    check(!(await page.locator('.rb-stage').isVisible()), '820: the page is not shown while the toggle is closed');
    let gap = await sideways(page);
    check(gap.page <= 0 && gap.root <= 0, `820: no sideways scroll, page closed (${gap.page}, ${gap.root})`);
    const sidebar = await page.locator('.rb-sidebar').boundingBox();
    check(sidebar !== null && sidebar.width >= 820 * 0.9, `820: the sidebar is ${Math.round(sidebar?.width ?? 0)} px of 820`);
    await toggle.click();
    const stage = await page.locator('.rb-stage').boundingBox();
    check(stage !== null && stage.width >= 820 * 0.9, `820: the opened page is ${Math.round(stage?.width ?? 0)} px of 820 (at least 90%)`);
    check(stage !== null && sidebar !== null && stage.y < sidebar.y + 1, '820: the page is above the sidebar');
    check((await page.locator('.rb-fab').getAttribute('data-folded')) !== null, '820: the floating menu starts folded'); // living-docs-exempt — e2e script
    await page.getByRole('toolbar', { name: 'Round actions' }).getByRole('button', { name: 'Open the menu' }).click();
    await page.getByRole('toolbar', { name: 'Round actions' }).getByRole('button', { name: 'Text size' }).click();
    for (const size of ['Small', 'Medium', 'Large']) {
      await page.getByRole('group', { name: 'Text size' }).getByRole('button', { name: size }).click();
      gap = await sideways(page);
      check(gap.page <= 0 && gap.root <= 0, `820: no sideways scroll at text size ${size} (${gap.page}, ${gap.root})`);
    }

    // J2: the text size changes, the default is at least 14 px, and the choice is remembered after a reload.
    await page.getByRole('group', { name: 'Text size' }).getByRole('button', { name: 'Medium' }).click();
    const medium = await bodySize(page);
    check(medium >= 14, `the default size (Medium) is ${medium} px, at least 14`);
    await page.getByRole('group', { name: 'Text size' }).getByRole('button', { name: 'Small' }).click();
    check((await bodySize(page)) < medium, `Small is ${await bodySize(page)} px, under the default`);
    await page.getByRole('group', { name: 'Text size' }).getByRole('button', { name: 'Large' }).click();
    const large = await bodySize(page);
    check(large >= 16, `Large is ${large} px`);
    await page.reload({ waitUntil: 'networkidle' });
    check((await bodySize(page)) === large, `the size survives a reload (${await bodySize(page)} px)`);
    const fresh = await page.context().newPage();
    await fresh.goto(url, { waitUntil: 'networkidle' });
    check((await bodySize(fresh)) === large, 'the size is the browser\'s: another tab of this browser has it too');
    const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await other.goto(url, { waitUntil: 'networkidle' });
    check((await bodySize(other)) === medium, `a new browser starts at the default (${await bodySize(other)} px)`);

    // J3: the focus order and the focus ring, in both layouts.
    for (const [width, height] of [[820, 1000], [1440, 900]]) {
      const tab = await open(url, width, height);
      const seen = [];
      for (let step = 0; step < 14; step += 1) {
        await tab.keyboard.press('Tab');
        seen.push(
          await tab.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body) return { tag: 'BODY', visible: false, ring: 0, text: '' };
            const box = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return {
              tag: el.tagName,
              cls: el.className?.toString?.() ?? '',
              visible: box.width > 0 && box.height > 0,
              ring: style.outlineStyle === 'none' ? 0 : Number.parseFloat(style.outlineWidth),
              text: (el.textContent ?? '').trim().slice(0, 24)
            };
          })
        );
      }
      const own = seen.filter((entry) => entry.tag !== 'IFRAME');
      check(own.every((entry) => entry.visible), `${width}: every one of 14 Tab stops is on something you can see`);
      check(own.every((entry) => entry.ring >= 2), `${width}: every one has a focus ring of 2 px or more (${own.map((entry) => entry.ring).join(' ')})`);
      if (width === 820) check(seen[0].cls.includes('rb-stage-toggle'), `${width}: the first Tab stop is the page toggle (${seen[0].text})`);
    }
  });

  await session('vi', { ...base, language: 'vi' }, async (url) => {
    const page = await open(url, 820, 1000);
    check(await page.getByRole('button', { name: 'Hiện trang' }).isVisible(), 'language vi: the page toggle says Hiện trang');
    check(await page.getByText('Cách dùng:').isVisible(), 'language vi: the how-to is introduced by "Cách dùng:"');
    check(!(await page.getByText('How to use:').count()), 'language vi: no English "How to use:" is left');
    const gap = await sideways(page);
    check(gap.page <= 0 && gap.root <= 0, `language vi: no sideways scroll at 820 (${gap.page}, ${gap.root})`);
    await page.getByRole('button', { name: 'Hiện trang' }).click();
    const stage = await page.locator('.rb-stage').boundingBox();
    check(stage !== null && stage.width >= 820 * 0.9, 'language vi: the opened page is at least 90% of the width');
  });
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
