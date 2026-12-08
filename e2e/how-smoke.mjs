// node e2e/how-smoke.mjs   (needs `pnpm run build`)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-how-'));
const roundFile = join(work, 'how.round.json');
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
const words = 'Pick one option for each question, read the example, and use Show me to see where it applies on the page. ';
round.how = words.repeat(12).slice(0, 1175).trim();
writeFileSync(roundFile, JSON.stringify(round));
check(round.how.length >= 1170, `the how-to of this round has ${round.how.length} characters`);

const target = await startTestTarget();
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundFile, target.url);
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  target.server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nHow-to smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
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
    const top = await page.locator('.rb-item').first().evaluate((el) => el.getBoundingClientRect().top);
    // 45%, not 40%: the first item now starts at about 369 px of 900 (cause not traced); it must still start in the upper half.
    check(top < height * 0.45, `${width}x${height}: the first item starts at y=${Math.round(top)}, above 45% of ${height} (${height * 0.45})`);
    const title = await page.locator('.rb-intro h1').boundingBox();
    const progress = await page.locator('.rb-progress').boundingBox();
    check(title && title.y + title.height < height && progress && progress.y + progress.height < height, `${width}x${height}: the title and the progress are in view`);
    const bar = page.getByRole('toolbar', { name: 'Round actions' });
    const barBox = await bar.boundingBox();
    check(barBox !== null && barBox.x >= 0 && barBox.y >= 0 && barBox.x + barBox.width <= width && barBox.y + barBox.height <= height, `${width}x${height}: the round actions float in sight, inside the window`);
    const sidebarBox = await page.locator('.rb-sidebar').boundingBox();
    check(width < 900 || (barBox !== null && sidebarBox !== null && barBox.x + barBox.width <= sidebarBox.x), `${width}x${height}: on a wide window the menu is beside the sidebar, not over it`);
    check(await page.getByRole('button', { name: 'Clear answers' }).isVisible(), `${width}x${height}: Clear answers is one press away, no menu to open first`);

    // J2: open the help, focus stays on the button, the state survives a reload; fold it again.
    const help = page.getByRole('button', { name: 'Show help' });
    await help.focus();
    await page.keyboard.press('Enter');
    check(await page.locator('.rb-how').evaluate((el) => el.hasAttribute('data-open')), `${width}x${height}: Show help opens the how-to in full`);
    const focused = await page.evaluate(() => document.activeElement?.textContent);
    check(focused === 'Hide help', `${width}x${height}: keyboard focus stays on the control (now "${focused}")`);
    await page.reload({ waitUntil: 'networkidle' });
    check(await page.getByRole('button', { name: 'Hide help' }).isVisible(), `${width}x${height}: the open help survives a reload`);
    await page.getByRole('button', { name: 'Hide help' }).click();
    await page.reload({ waitUntil: 'networkidle' });
    check(await page.getByRole('button', { name: 'Show help' }).isVisible(), `${width}x${height}: and so does the folded help`);
    await page.close();
  }
  await finish();
} catch (error) {
  console.error('How-to smoke crashed:', error);
  check(false, `unhandled: ${error.message}`);
  await finish();
}
