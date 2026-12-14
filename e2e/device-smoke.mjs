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
  // V1: on a laptop the page fills the stage; a device lays it out at its own width AND height (scaled to the width of the stage); "Fit the stage" goes back. living-docs-exempt — e2e script
  const wide = await openPage(await browser.newContext({ viewport: { width: 1400, height: 900 } }));
  const stage = await wide.page.locator('.rb-stage').boundingBox();
  const list = wide.page.getByRole('combobox', { name: 'Device' });
  const size = () => wide.frame.evaluate(() => [window.innerWidth, window.innerHeight]);
  const fill = await wide.laidOut();
  check(Math.abs(fill - stage.width) <= 2, `1400: at first the page is laid out at the width of the stage (${fill} of ${Math.round(stage.width)})`);

  await list.selectOption('iphone-se');
  await sleep(500);
  check(JSON.stringify(await size()) === '[375,667]', `1400: iPhone SE lays the page out at 375 x 667 (${await size()})`);
  check((await wide.page.getByRole('note').count()) === 0, '1400: the note is closed at first'); // living-docs-exempt — e2e script
  await wide.page.getByRole('button', { name: 'About this preview' }).click();
  check(await wide.page.getByRole('note').filter({ hasText: 'real phone' }).isVisible(), '1400: About opens a note that says only the screen size changes and points to a real phone');
  await wide.page.getByRole('button', { name: 'About this preview' }).click();
  check(await wide.page.getByText('Shown at 100%').isVisible(), '1400: the scale is shown (100% for a phone on a laptop)');
  const edge = await wide.page.locator('.rb-device-page').evaluate((page) => getComputedStyle(page).boxShadow);
  check(edge !== 'none' && /8px/.test(edge), `1400: an edge is drawn round the page like the body of the device (${edge})`);
  const se = await wide.shown();
  check(Math.abs(se.width - 375) <= 2 && Math.abs(se.height - 667) <= 2, `1400: the iPhone SE page is drawn 375 x 667, not stretched (${Math.round(se.width)} x ${Math.round(se.height)})`);
  check(await wide.frame.evaluate(() => window.__sentinel === 1), '1400: choosing a device does not load the page again');

  await list.selectOption('ipad');
  await sleep(500);
  check(JSON.stringify(await size()) === '[810,1080]', `1400: iPad lays the page out at 810 x 1080 (${await size()})`);
  const ipad = await wide.shown();
  check(ipad.width <= stage.width + 1, `1400: the iPad page is scaled to the width of the stage (${Math.round(ipad.width)} of ${Math.round(stage.width)})`);
  check(await wide.page.getByText(/Shown at (9[0-9]|8[0-9])%/).isVisible(), '1400: the scale of the iPad (under 100%) is shown');
  const room = await wide.page.locator('.rb-device-view').evaluate((view) => [view.scrollHeight, view.clientHeight]);
  check(room[0] > room[1], `1400: a device taller than the stage scrolls inside it (${room[0]} in ${room[1]})`);
  await wide.page.getByRole('button', { name: 'Rotate the device' }).click();
  await sleep(500);
  check(JSON.stringify(await size()) === '[1080,810]', `1400: Rotate holds the iPad sideways, 1080 x 810 (${await size()})`);
  await wide.page.getByRole('button', { name: 'Rotate the device' }).click();
  await sleep(400);

  await list.selectOption('laptop');
  await sleep(500);
  check(JSON.stringify(await size()) === '[1280,720]', `1400: Laptop lays the page out at 1280 x 720 (${await size()})`);

  // V1b: Responsive starts from the screen that was on, and is set by typing or by dragging an edge. living-docs-exempt — e2e script
  await list.selectOption('responsive');
  await sleep(500);
  check(JSON.stringify(await size()) === '[1280,720]', `1400: Responsive starts from the screen that was on (${await size()})`);
  const widthBox = wide.page.getByRole('spinbutton', { name: 'Width in pixels' });
  const heightBox = wide.page.getByRole('spinbutton', { name: 'Height in pixels' });
  await widthBox.fill('500');
  await heightBox.fill('600');
  await sleep(500);
  check(JSON.stringify(await size()) === '[500,600]', `1400: typing 500 and 600 sets the size (${await size()})`);
  const drag = async (axis, dx, dy) => {
    const grip = await wide.page.locator(`.rb-device-grip[data-axis="${axis}"]`).boundingBox();
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await wide.page.mouse.move(x, y);
    await wide.page.mouse.down();
    await wide.page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
    await wide.page.mouse.move(x + dx, y + dy, { steps: 4 });
    await wide.page.mouse.up();
    await sleep(400);
  };
  await drag('width', -100, 0);
  check(JSON.stringify(await size()) === '[400,600]', `1400: dragging the right edge 100 px left makes it 400 wide (${await size()})`);
  check((await widthBox.inputValue()) === '400', `1400: the width box follows the drag (${await widthBox.inputValue()})`);
  await drag('height', 0, 80);
  check(JSON.stringify(await size()) === '[400,680]', `1400: dragging the bottom edge 80 px down makes it 680 high (${await size()})`);
  await drag('both', 50, -30);
  check(JSON.stringify(await size()) === '[450,650]', `1400: dragging the corner moves both (${await size()})`);
  await wide.page.getByRole('button', { name: 'Rotate the device' }).click();
  await sleep(400);
  check(JSON.stringify(await size()) === '[650,450]', `1400: Rotate swaps the width and the height of a custom size (${await size()})`);
  await widthBox.fill('50');
  await sleep(300);
  check(JSON.stringify(await size()) === '[650,450]', `1400: a size under the limit is not taken (${await size()})`);
  await widthBox.blur();
  check((await widthBox.inputValue()) === '650', `1400: leaving the box puts the real width back (${await widthBox.inputValue()})`);
  await widthBox.fill('1600'); // wider than the stage, so the page is drawn scaled down: the edge must still follow the pointer. living-docs-exempt — e2e script
  await sleep(500);
  await drag('width', -100, 0);
  const scaledWidth = (await size())[0];
  check(Math.abs(scaledWidth - (1600 - 100 / ((stage.width - 16) / 1600))) <= 8, `1400: dragging a scaled-down page 100 px of screen is more than 100 px of page (1600 became ${scaledWidth})`);

  await wide.card.getByRole('radio').first().click();
  await sleep(900);
  check((await wide.label()) === 'Sign In With Passkey', `1400: a chosen option still changes the page at a custom size (${await wide.label()})`);

  await list.selectOption({ label: 'Fit the stage' });
  await sleep(500);
  check(Math.abs((await wide.laidOut()) - stage.width) <= 2, `1400: "Fit the stage" goes back to the width of the stage (${await wide.laidOut()})`);
  await wide.page.context().close();

  // V2: on a phone the page is the screen width already; a device that is wider is scaled whole into the screen.
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const small = await openPage(phoneCtx, true);
  check((await small.laidOut()) === 390, `390: at first the page is laid out at the screen width (${await small.laidOut()})`);
  await small.page.getByRole('combobox', { name: 'Device' }).selectOption('laptop');
  await sleep(600);
  const laptop = await small.frame.evaluate(() => [window.innerWidth, window.innerHeight]);
  check(JSON.stringify(laptop) === '[1280,720]', `390: Laptop lays the page out at 1280 x 720 (${laptop})`);
  const fit = await small.shown();
  check(fit.x >= -1 && fit.x + fit.width <= 391, `390: the laptop page is scaled whole into the screen (x ${Math.round(fit.x)}, ${Math.round(fit.width)} wide)`);
  const sideways = await small.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(sideways <= 0, `390: the board does not scroll sideways (${sideways})`);
  await phoneCtx.close();
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
