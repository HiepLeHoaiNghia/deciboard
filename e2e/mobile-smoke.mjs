// node e2e/mobile-smoke.mjs   (needs `pnpm run build`)
// A phone (390x844, touch): the sidebar is visible at once, it cannot be left collapsed, the page opens and closes, and the answers go in. living-docs-exempt — e2e script; issue #20.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs'; // living-docs-exempt — e2e script

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-mobile-'));
const roundFile = join(work, 'r.round.json');
copyFileSync(join(root, 'e2e/fixtures/api-style.round.json'), roundFile);
const child = spawn(process.execPath, [join(root, 'dist/cli.mjs'), 'ask', roundFile, '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DECIBOARD_HEADLESS: '1' } });
let err = '';
let exited = null;
child.stderr.on('data', (chunk) => (err += chunk));
child.on('exit', (code) => (exited = code));
for (let i = 0; i < 100 && !/Board: (\S+)/.test(err); i++) await sleep(100);
const boardUrl = /Board: (\S+)/.exec(err)?.[1];
const browser = await chromium.launch({ headless: true });
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const LAYOUT_KEY = 'review-board-layout-api-style';

const box = (page, selector) => page.locator(selector).first().boundingBox();
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nMobile smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  // K1: a layout saved as collapsed (from a wide window, or tapped by mistake) does not blank a phone.
  const collapsed = await (await browser.newContext(phone)).newPage();
  await collapsed.addInitScript(([key]) => localStorage.setItem(key, JSON.stringify({ open: false, preset: 'balanced', px: null, sections: [], help: false })), [LAYOUT_KEY]);
  await collapsed.goto(boardUrl, { waitUntil: 'networkidle' });
  check(await collapsed.locator('.rb-sidebar').isVisible(), '390: the sidebar is shown although the saved layout was collapsed'); // living-docs-exempt — e2e script
  check((await collapsed.locator('.rb-rail').count()) === 0, '390: no rail stands in place of the sidebar');
  await collapsed.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  check(await collapsed.getByRole('radio').first().isVisible(), '390: the options are on screen once a group is open');
  await collapsed.context().close();

  // K2: the first screen.
  const page = await (await browser.newContext(phone)).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  const sidebar = await box(page, '.rb-sidebar');
  check(sidebar !== null && sidebar.width >= 390 * 0.95 && sidebar.height >= 844 * 0.6, `390: the sidebar fills the screen (${Math.round(sidebar?.width ?? 0)}x${Math.round(sidebar?.height ?? 0)})`);
  check(!(await page.locator('.rb-sidebar [data-focus="collapse"]').isVisible()), '390: there is no button to collapse the sidebar');
  check((await sideways(page)) <= 0, `390: no sideways scroll (${await sideways(page)})`);

  // K3: choose an option, open and close the page; the sidebar keeps its size and stays reachable.
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  await page.getByRole('radio').first().tap();
  await sleep(1200);
  check(await page.getByRole('radio').first().isChecked(), '390: a tap chooses an option');
  await page.getByRole('button', { name: 'Show page' }).tap();
  check(await page.locator('.rb-stage').isVisible(), '390: Show page opens the stage');
  const open = await box(page, '.rb-sidebar');
  check(open !== null && open.width >= 390 * 0.95 && open.height > 150, `390: the sidebar is still there under the stage (${Math.round(open?.height ?? 0)} px high)`);
  const stage = await box(page, '.rb-stage');
  check(stage !== null && stage.y + stage.height <= 844, '390: the stage ends inside the screen');
  await page.getByRole('button', { name: 'Hide page' }).tap();
  check(!(await page.locator('.rb-stage').isVisible()), '390: Hide page closes the stage');

  // K5: nothing a phone cannot use: no width presets, and the floating menu starts folded so it does not cover the options. living-docs-exempt — e2e script.
  const fresh = await (await browser.newContext(phone)).newPage();
  await fresh.goto(boardUrl, { waitUntil: 'networkidle' });
  check(!(await fresh.locator('.rb-sidebar .rb-head').isVisible()), '390: the width presets are not shown');
  check((await fresh.locator('.rb-fab').getAttribute('data-folded')) !== null, '390: the floating menu starts folded on a first visit');
  const fab = await box(fresh, '.rb-fab');
  check(fab !== null && fab.height < 120, `390: the folded menu is small (${Math.round(fab?.height ?? 0)} px high)`);
  await fresh.context().close();

  // K4: Submit is reachable by touch and the answers go in.
  const submit = page.getByRole('button', { name: /Confirm all|Submit decisions/ });
  await submit.scrollIntoViewIfNeeded();
  const where = await submit.boundingBox();
  check(where !== null && where.y + where.height <= 844 && where.x >= 0 && where.x + where.width <= 390, '390: the Submit button is fully on screen once scrolled to');
  await submit.tap();
  for (let i = 0; i < 60 && exited === null; i++) await sleep(100);
  check(exited === 0, `390: ask exits 0 after Submit by touch (exit ${exited})`);

  // K6: the mock of a ui decision on the real page, by touch: Show me opens the page, a tapped option changes it.
  const app = await startTestTarget();
  copyFileSync(join(root, 'e2e/fixtures/sample.round.json'), join(work, 'sample.round.json')); // a copy: the answers file is written beside the round. living-docs-exempt — e2e script
  const second = await startDeciboard(join(root, 'dist/cli.mjs'), join(work, 'sample.round.json'), app.url);
  try {
    const ui = await (await browser.newContext(phone)).newPage();
    await ui.goto(second.boardUrl, { waitUntil: 'networkidle' });
    await ui.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
    const card = ui.locator('.rb-item', { hasText: 'UI-1' }).first();
    await card.scrollIntoViewIfNeeded();
    await card.getByRole('button', { name: /Show me/ }).tap();
    await sleep(1500);
    const frame = ui.frames().find((f) => f !== ui.mainFrame());
    check(await ui.locator('.rb-stage').isVisible() && frame !== undefined, '390: Show me opens the real page in the stage');
    const label = () => frame?.evaluate(() => document.querySelector('#login-btn')?.textContent?.trim());
    check((await label()) === 'Sign In', `390: the real page shows its own button first (${await label()})`);
    await card.getByRole('radio').first().tap();
    await sleep(900);
    check((await label()) === 'Sign In With Passkey', `390: tapping an option changes the button on the real page (${await label()})`);
    const shown = await box(ui, '.rb-stage');
    check(shown !== null && shown.width >= 390 * 0.95, `390: the real page is as wide as the screen (${Math.round(shown?.width ?? 0)} px)`);
    await ui.context().close();
  } finally {
    second.child.kill('SIGINT');
    app.server.close();
  }
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
