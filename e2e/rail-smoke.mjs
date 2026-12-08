// node e2e/rail-smoke.mjs   (needs `pnpm run build`)
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-rail-'));
const roundFile = join(work, 'rail.round.json');
copyFileSync(join(root, 'e2e/fixtures/sample.round.json'), roundFile);
const round = JSON.parse(readFileSync(roundFile, 'utf8'));
const ids = round.items.map((item) => item.id);

const target = await startTestTarget();
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundFile, target.url);
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  target.server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nRail smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

const current = (page) => page.evaluate(() => document.querySelector('.rb-item[data-current]')?.getAttribute('data-item') ?? null);
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-item') ?? null);

try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  const open = await page.locator('details.rb-section[open]').count();
  const listed = await page.locator('.rb-ri').count();
  check(listed === ids.length && open < round.groups.length, `all ${listed} of ${ids.length} items are listed while only ${open} of ${round.groups.length + 1} sections are open`);
  check((await page.locator('.rb-irail-head b').textContent()) === `${ids.length} left`, `the count says "${ids.length} left"`);

  // J1: an answer changes the status at once, and the count.
  const first = ids[0];
  await page.locator(`div[data-item="${first}"] label.rb-choice`).first().click();
  check((await page.locator(`.rb-ri[data-id="${first}"]`).getAttribute('data-status')) === 'answered', `answering ${first} turns its mark to answered`);
  check((await page.locator('.rb-irail-head b').textContent()) === `${ids.length - 1} left`, 'and the count goes down by one');
  await page.getByRole('checkbox', { name: 'Unanswered only' }).check();
  check((await page.locator(`.rb-ri[data-id="${first}"]`).count()) === 0 && (await page.locator('.rb-ri').count()) === ids.length - 1, 'Unanswered only hides the answered item');
  await page.getByRole('checkbox', { name: 'Unanswered only' }).uncheck();
  check((await page.locator('.rb-ri').count()) === ids.length, 'and turning it off lists everything again');

  // Pressing an item of a closed group opens it and scrolls to it.
  const far = ids[ids.length - 1];
  await page.locator(`.rb-ri[data-id="${far}"]`).click();
  await page.waitForTimeout(300);
  const box = await page.locator(`div[data-item="${far}"]`).boundingBox();
  check(box !== null && box.y >= 0 && box.y < 900, `pressing ${far} opens its section and brings the card into view (y=${box ? Math.round(box.y) : 'none'})`);
  check((await current(page)) === far && (await focused(page)) === far, `${far} is the current item and has the focus`);

  // J2: j and k.
  await page.locator(`.rb-ri[data-id="${ids[2]}"]`).click();
  await page.waitForTimeout(200);
  await page.keyboard.press('j');
  await page.waitForTimeout(250);
  check((await current(page)) === ids[3] && (await focused(page)) === ids[3], `j moves to ${ids[3]} and focuses it`);
  await page.keyboard.press('k');
  await page.waitForTimeout(250);
  check((await current(page)) === ids[2], `k moves back to ${ids[2]}`);

  // Typing j in a note goes nowhere.
  await page.locator(`div[data-item="${ids[2]}"] label.rb-choice`).first().click(); // living-docs-exempt — e2e script
  await page.locator(`div[data-item="${ids[2]}"]`).getByRole('button', { name: /Decided \+ note/ }).click();
  const note = page.locator(`div[data-item="${ids[2]}"] .rb-vd-box textarea`);
  await note.click();
  await page.keyboard.type('jjk');
  check((await note.inputValue()) === 'jjk' && (await current(page)) === ids[2], 'typing "jjk" in a note types it and does not navigate');
  await finish();
} catch (error) {
  console.error('Rail smoke crashed:', error);
  check(false, `unhandled: ${error.message}`);
  await finish();
}
