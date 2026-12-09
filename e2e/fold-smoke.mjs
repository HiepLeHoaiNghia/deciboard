// node e2e/fold-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — this repo has no docs/features; docs/board-help.md and docs/export.md describe what this proves.
// In a real browser: cards fold to one line and open again, Collapse all / Expand all, the Export dialog opens from the menu and stays inside the
// window, and at several sidebar widths the cards fill their row with no sideways scroll.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-fold-'));
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/api-style.round.json'), 'utf8'));
const first = round.items[0];
round.items = ['A', 'B', 'C', 'D', 'E'].map((letter) => ({ ...structuredClone(first), id: `API-${letter}`, question: `${first.question} (${letter})` }));
const roundPath = join(work, 'r.round.json');
writeFileSync(roundPath, JSON.stringify(round));
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundPath);
const browser = await chromium.launch({ headless: true });

const open = async (width, height, px) => {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [`review-board-layout-${round.id}`, JSON.stringify({ open: true, preset: 'balanced', px, sections: [round.groups[0].id], help: false })]);
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  return page;
};

try {
  const page = await open(1400, 1000, 560);
  const cards = page.locator('.rb-item');
  check((await cards.count()) === 5 && (await page.getByRole('button', { name: 'Collapse all' }).count()) === 1, 'five cards, and the bar with Collapse all');
  await cards.nth(0).getByRole('radio').first().click();
  await cards.nth(1).getByRole('radio').first().click();
  await page.waitForTimeout(300);
  check((await page.locator('.rb-item[data-folded=true]').count()) === 0, 'answering a card does not fold it under the hand');
  await page.getByRole('button', { name: 'Collapse all' }).click();
  check((await page.locator('.rb-item[data-folded=true]').count()) === 5, 'Collapse all folds every card');
  const heights = await cards.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
  check(heights.every((height) => height < 90), `a folded card is one short line (${heights.join(', ')} px)`);
  const text = await cards.nth(0).innerText();
  check(/Chosen:/.test(text) && /Not answered yet/.test(await cards.nth(2).innerText()), 'a folded card says what is chosen, or that nothing is');
  await page.getByRole('button', { name: 'Expand API-C' }).click();
  check((await cards.nth(2).getByRole('radio').count()) > 0, 'its own button opens one card');
  await page.getByRole('button', { name: 'Expand all' }).click();
  check((await page.locator('.rb-item[data-folded=true]').count()) === 0, 'Expand all opens every card');

  await page.getByRole('button', { name: 'Export' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export' });
  const box = await dialog.boundingBox();
  check(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1400 && box.y + box.height <= 1000, 'the Export dialog opens from the menu, whole inside the window');
  check((await dialog.getByRole('button', { name: 'Copy review.json' }).count()) === 1, 'and holds the export');
  await page.keyboard.press('Escape');
  check((await page.getByRole('dialog', { name: 'Export' }).count()) === 0 && (await page.locator('[data-section=export]').count()) === 0, 'Esc closes it, and the sidebar has no Export section any more');

  for (const [width, px] of [[1100, 320], [1100, 500], [1100, 700], [1400, 900], [480, null]]) {
    const view = await open(width, 900, px);
    const measured = await view.evaluate(() => {
      const scroll = document.querySelector('.rb-scroll');
      const row = document.querySelector('.rb-items').getBoundingClientRect();
      const card = document.querySelector('.rb-item').getBoundingClientRect();
      const question = document.querySelector('.rb-q > span').getBoundingClientRect();
      return { sideways: scroll.scrollWidth - scroll.clientWidth, share: Math.round((100 * card.width) / row.width), lines: Math.round(question.height / 19) };
    });
    check(measured.sideways === 0, `${width}px, sidebar ${px ?? 'auto'}: no sideways scroll`);
    check(measured.lines <= 3, `${width}px, sidebar ${px ?? 'auto'}: the question is not squeezed to one word a line (${measured.lines} lines)`);
    if (px !== null && px >= 700) check(measured.share >= 45, `${width}px, sidebar ${px}: the card uses its share of the row (${measured.share}%)`);
  }
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
}
await browser.close();
child.kill('SIGINT');
rmSync(work, { recursive: true, force: true });
const failed = results.filter((entry) => !entry.ok);
console.log(`\nFold smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length > 0 ? 1 : 0);
