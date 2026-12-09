// node e2e/menu-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — this repo has no docs/features; docs/board-help.md describes what this proves.
// The floating round menu is dragged by its handle, stays inside the page under review, is remembered after a reload, folds to its handle,
// and goes back to its place with a double press.
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-menu-'));
copyFileSync(join(root, 'e2e/fixtures/sample.round.json'), join(work, 'r.round.json'));
const target = await startTestTarget();
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), join(work, 'r.round.json'), target.url);
const browser = await chromium.launch({ headless: true });

const bar = (page) => page.getByRole('toolbar', { name: 'Round actions' });
const handle = (page) => page.getByRole('button', { name: 'Move the menu' });
const rect = async (page) => (await bar(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
const drag = async (page, dx, dy) => {
  const grip = await handle(page).boundingBox();
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
};

try {
  check(Boolean(boardUrl), 'the board opened');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  const home = await rect(page);
  const sidebar = await page.locator('.rb-sidebar').boundingBox();

  await drag(page, -300, 200);
  const moved = await rect(page);
  check(Math.abs(moved.x - (home.x - 300)) <= 2 && Math.abs(moved.y - (home.y + 200)) <= 2, `the handle drags the menu (moved ${Math.round(moved.x - home.x)}, ${Math.round(moved.y - home.y)} for -300, +200)`);

  await drag(page, -5000, 5000);
  const corner = await rect(page);
  check(corner.x >= 0 && corner.y + corner.height <= 900 && corner.x + corner.width <= sidebar.x, 'dragged far past the edges it stays inside the page, at the bottom left');
  await drag(page, 5000, -5000);
  const top = await rect(page);
  check(top.y >= 0 && top.x + top.width <= sidebar.x + 1, `dragged to the top right it stays on the page and never goes over the sidebar (right edge ${Math.round(top.x + top.width)}, sidebar at ${Math.round(sidebar.x)})`);

  await drag(page, -200, 300);
  const placed = await rect(page);
  await page.reload({ waitUntil: 'networkidle' });
  const again = await rect(page);
  check(Math.abs(again.x - placed.x) <= 1 && Math.abs(again.y - placed.y) <= 1, 'after a reload the menu is where it was left');

  await page.getByRole('button', { name: 'Fold the menu' }).click();
  check((await page.getByRole('button', { name: 'Clear answers' }).count()) === 0, 'Fold leaves the handle and the fold button only');
  const folded = await rect(page);
  check(folded.height < placed.height / 2, `the folded menu is small (${Math.round(folded.height)} px against ${Math.round(placed.height)})`);
  await page.reload({ waitUntil: 'networkidle' });
  check((await page.getByRole('button', { name: 'Open the menu' }).count()) === 1, 'it is still folded after a reload');
  await page.getByRole('button', { name: 'Open the menu' }).click();
  check(await page.getByRole('button', { name: 'Clear answers' }).isVisible(), 'Open brings the actions back');

  await handle(page).dblclick();
  const back = await rect(page);
  check(Math.abs(back.x - home.x) <= 1 && Math.abs(back.y - home.y) <= 1, 'a double press on the handle puts the menu back in its place');

  // A narrow window: the menu is at a corner of the window and is dragged inside it.
  const narrow = await (await browser.newContext({ viewport: { width: 820, height: 1000 } })).newPage();
  await narrow.goto(boardUrl, { waitUntil: 'networkidle' });
  await drag(narrow, -5000, -5000);
  const nTop = await rect(narrow);
  check(nTop.x >= 0 && nTop.y >= 0, 'on a narrow window it stays inside the window at the top left');
  await drag(narrow, 5000, 5000);
  const nEnd = await rect(narrow);
  check(nEnd.x + nEnd.width <= 820 && nEnd.y + nEnd.height <= 1000, 'and at the bottom right');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  await browser.close();
  child.kill('SIGINT');
  target.server.close();
  rmSync(work, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nMenu smoke: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
