// node e2e/overflow-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — this repo has no docs/features; docs/board-help.md describes what this proves.
// The sidebar never scrolls sideways: a card with long option labels and a trail of changes (rows of chips that do not wrap) stays inside its card,
// at every width of the sidebar and at the narrowest window.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-overflow-'));
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
const first = round.items[0];
const long = (text) => `${text} — Chips gọn + lưới 2 cột song song (Source | Last Updated), thu gọn subheader và spacing, không đè nhau trên Domain Detail`;
first.options.forEach((option) => (option.label = long(option.label)));
const roundPath = join(work, 'r.round.json');
writeFileSync(roundPath, JSON.stringify(round));
const target = await startTestTarget();
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundPath, target.url);
const browser = await chromium.launch({ headless: true });

/** How far the sidebar and the page can be scrolled sideways, and how far any card sticks out of the sidebar's scroll area. */
const sideways = (page) =>
  page.evaluate(() => {
    const scroll = document.querySelector('.rb-scroll');
    const area = scroll.getBoundingClientRect();
    const out = [...scroll.querySelectorAll('.rb-item, .rb-item *')].reduce((worst, el) => {
      const box = el.getBoundingClientRect();
      return box.width === 0 ? worst : Math.max(worst, box.right - area.right);
    }, 0);
    return { scroll: scroll.scrollWidth - scroll.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: Math.round(out) };
  });

try {
  check(Boolean(boardUrl), 'the board opened');
  for (const [width, height, preset] of [[1440, 900, 'Preview'], [1440, 900, 'Wide'], [820, 1000, null]]) {
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
    await page.goto(boardUrl, { waitUntil: 'networkidle' });
    if (preset) await page.getByRole('button', { name: new RegExp(preset, 'i') }).first().click().catch(() => undefined);
    await page.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d, i) => (d.open = i === 0)));
    const card = page.locator(`div[data-item="${first.id}"]`);
    const [a, b] = first.options;
    for (const option of [a, b, a, b]) {
      await card.getByRole('radio', { name: option.label }).check();
      await page.waitForTimeout(120);
    }
    await card.getByRole('radio', { name: b.label }).click(); // again: the answer is taken back, so a "no answer" row follows
    await page.waitForTimeout(300);
    await card.locator('summary', { hasText: /earlier/ }).click();
    const gap = await sideways(page);
    check(gap.scroll <= 0 && gap.page <= 0 && gap.out <= 1, `${width}x${height}${preset ? ` (${preset})` : ''}: no sideways scroll (sidebar ${gap.scroll}, page ${gap.page}, card sticks out ${gap.out}px)`);
  }
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  await browser.close();
  child.kill('SIGINT');
  target.server.close();
  rmSync(work, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nOverflow smoke: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
