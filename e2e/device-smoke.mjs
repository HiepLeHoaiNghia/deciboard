// node e2e/device-smoke.mjs   (needs `pnpm run build`)
// The Phone / Desktop switch of the page under review: the width the page is laid out at, on a laptop and on a phone. living-docs-exempt — e2e script.
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-device-'));
copyFileSync(join(root, 'e2e/fixtures/sample.round.json'), join(work, 'r.round.json'));
const app = await startTestTarget();
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), join(work, 'r.round.json'), app.url);
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  app.server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nDevice smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

/** Opens the page under review through Show me on the UI-1 item, and returns what is needed to look at it. */
async function openPage(context, narrow) {
  const page = await context.newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  const expand = page.getByRole('button', { name: 'Expand all' }); // answered cards come back folded. living-docs-exempt — e2e script
  if (await expand.isEnabled()) await expand.click();
  const card = page.locator('.rb-item', { hasText: 'UI-1' }).first();
  await card.scrollIntoViewIfNeeded();
  await card.getByRole('button', { name: /Show me/ }).click();
  await sleep(1500);
  const frame = page.frames().find((f) => f !== page.mainFrame());
  await frame.evaluate(() => (window.__sentinel = 1));
  const shown = () => page.locator('.rb-stage iframe.rb-frame').boundingBox();
  const laidOut = () => frame.evaluate(() => window.innerWidth);
  const label = () => frame.evaluate(() => document.querySelector('#login-btn')?.textContent?.trim());
  return { page, card, frame, shown, laidOut, label, narrow };
}

try {
  // V1: on a laptop the page fills the stage; Phone lays it out at 390 and Desktop at 1280 (scaled down to fit); pressing the one that is on goes back.
  const wide = await openPage(await browser.newContext({ viewport: { width: 1400, height: 900 } }));
  const stage = await wide.page.locator('.rb-stage').boundingBox();
  const fill = await wide.laidOut();
  check(Math.abs(fill - stage.width) <= 2, `1400: at first the page is laid out at the width of the stage (${fill} of ${Math.round(stage.width)})`);

  await wide.page.getByRole('button', { name: 'Phone' }).click();
  await sleep(500);
  check((await wide.laidOut()) === 390, `1400: Phone lays the page out at 390 (${await wide.laidOut()})`);
  check(await wide.page.getByRole('note').filter({ hasText: 'real phone' }).isVisible(), '1400: a note says only the width changes and points to a real phone'); // living-docs-exempt — e2e script
  const phone = await wide.shown();
  check(Math.abs(phone.width - 390) <= 2, `1400: the phone page is drawn 390 wide, not stretched (${Math.round(phone.width)})`);
  check(await wide.frame.evaluate(() => window.__sentinel === 1), '1400: switching the width does not load the page again');

  await wide.page.getByRole('button', { name: 'Desktop' }).click();
  await sleep(500);
  check((await wide.laidOut()) === 1280, `1400: Desktop lays the page out at 1280 (${await wide.laidOut()})`);
  const desk = await wide.shown();
  check(desk.width <= stage.width + 1, `1400: the desktop page is scaled to fit the stage (${Math.round(desk.width)} of ${Math.round(stage.width)})`);

  await wide.card.getByRole('radio').first().click();
  await sleep(900);
  check((await wide.label()) === 'Sign In With Passkey', `1400: a chosen option still changes the page at the desktop width (${await wide.label()})`);

  await wide.page.getByRole('button', { name: 'Desktop' }).click();
  await sleep(500);
  check(Math.abs((await wide.laidOut()) - stage.width) <= 2, `1400: pressing Desktop again goes back to the width of the stage (${await wide.laidOut()})`);
  await wide.page.context().close();

  // V2: on a phone the page is the phone width already; Desktop shows the desktop layout, scaled to the screen.
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const small = await openPage(phoneCtx, true);
  check((await small.laidOut()) === 390, `390: at first the page is laid out at the screen width (${await small.laidOut()})`);
  await small.page.getByRole('button', { name: 'Desktop' }).tap();
  await sleep(600);
  check((await small.laidOut()) === 1280, `390: Desktop lays the page out at 1280 (${await small.laidOut()})`);
  const fit = await small.shown();
  check(fit.x >= -1 && fit.x + fit.width <= 391, `390: the desktop page is scaled whole into the screen (x ${Math.round(fit.x)}, ${Math.round(fit.width)} wide)`);
  const sideways = await small.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(sideways <= 0, `390: the board does not scroll sideways (${sideways})`);
  await phoneCtx.close();
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
