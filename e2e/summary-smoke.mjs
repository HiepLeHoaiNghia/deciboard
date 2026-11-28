// node e2e/summary-smoke.mjs   (needs `pnpm run build`)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-summary-'));
const roundFile = join(work, 'summary.round.json');
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
const sentence = 'The seat that owns this decision keeps its own copy of the context so that it can work for hours without asking again';
round.items[0].why = `${sentence} and then some more words to run past the limit of one sentence ${'and more '.repeat(10)}. ${'A later sentence adds more detail about the cost. '.repeat(20)}`.slice(0, 977);
delete round.items[0].summary;
writeFileSync(roundFile, JSON.stringify(round));
const id = round.items[0].id;
check(round.items[0].why.length === 977, `the why of ${id} has ${round.items[0].why.length} characters`);

const target = await startTestTarget();
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundFile, target.url);
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  target.server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nSummary smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  for (const [width, height] of [
    [1440, 900],
    [820, 1000]
  ]) {
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
    await page.goto(boardUrl, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d, i) => (d.open = i === 0)));
    const card = page.locator(`div[data-item="${id}"]`);
    const lines = await card.locator('.rb-summary').evaluate((el) => el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight));
    check(lines <= 3.05, `${width}x${height}: the summary of a 977-character why is ${lines.toFixed(1)} lines (at most 3)`);
    const shown = (await card.locator('.rb-summary').textContent()) ?? '';
    check(shown.length <= 160 || shown.endsWith('…') || shown.length <= 161, `${width}x${height}: and at most 160 characters (${shown.length})`);
    const details = card.locator('details.rb-details');
    check(!(await details.evaluate((el) => el.open)), `${width}x${height}: Details is closed`);
    await details.locator('summary').click();
    const text = (await details.textContent()) ?? '';
    check(['Where', 'Example', 'What changes on screen'].every((label) => text.includes(label)) && !text.includes('Why'), `${width}x${height}: Details has Where, Example and What changes on screen, and no Why`);
    await card.getByRole('button', { name: 'Show more' }).click();
    const full = (await card.locator('.rb-summary').textContent()) ?? '';
    check(full.length >= 900, `${width}x${height}: Show more reveals the whole why (${full.length} characters)`);
    check(await card.getByRole('button', { name: 'Show less' }).isVisible(), `${width}x${height}: and offers Show less`);
    await page.close();
  }
  await finish();
} catch (error) {
  console.error('Summary smoke crashed:', error);
  check(false, `unhandled: ${error.message}`);
  await finish();
}
