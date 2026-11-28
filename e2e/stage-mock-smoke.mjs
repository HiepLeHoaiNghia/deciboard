// node e2e/stage-mock-smoke.mjs   (needs `pnpm run build`)
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-stagemock-'));
const pages = { '/': 'The page under review', '/mock-a': 'MOCK A: tabs', '/mock-b': 'MOCK B: sidebar' };
const server = createServer((request, response) => {
  const path = (request.url ?? '/').split('?')[0];
  response.writeHead(path in pages ? 200 : 404, { 'content-type': 'text/html' });
  response.end(`<!doctype html><html><body style="font:20px sans-serif"><h1>${pages[path] ?? 'not found'}</h1></body></html>`);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const ui = (id, question) => ({
  id,
  group: 'g',
  kind: 'ui',
  question,
  where: 'the page',
  target: 'h1',
  example: 'A or B.',
  onScreen: 'A mock.',
  diagram: 'flow [LR]\nUser -> Page',
  options: [
    { value: 'a', label: 'Tabs', diagram: 'flow [LR]\nUser -> Tabs', preview: { url: '/mock-a' } },
    { value: 'b', label: 'Sidebar', diagram: 'flow [LR]\nUser -> Sidebar', preview: { url: '/mock-b' } }
  ]
});
const round = {
  id: 'ui-mock',
  title: 'Navigation',
  how: 'Pick one.',
  noPreference: 'No preference',
  language: 'en',
  groups: [{ id: 'g', label: 'Group', how: 'Choose.' }],
  conflicts: [],
  items: [ui('UI-1', 'Tabs or sidebar?'), ui('UI-2', 'Where does search go?')]
};
const roundFile = join(work, 'ui-mock.round.json');
writeFileSync(roundFile, JSON.stringify(round));
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundFile, `http://127.0.0.1:${server.address().port}/`);
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nStage mock smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  const stage = page.locator('.rb-stage');
  check(await page.getByRole('tab', { name: 'Diagram' }).getAttribute('aria-selected') === 'true', 'the diagram is the first view and there is a Mock tab beside it');
  check(await stage.getByText(/· UI-1/).isVisible(), 'the stage is on the first item');

  await page.getByRole('tab', { name: 'Mock' }).click();
  await page.waitForTimeout(400);
  check(await page.frameLocator('iframe[title="Page under review"]').getByText('The page under review').isVisible(), 'the Mock tab shows the page under review in its frame');

  const card1 = page.locator('[data-item="UI-1"]');
  await card1.getByRole('radio', { name: /^Tabs/ }).click();
  await page.waitForTimeout(600);
  check(await page.frameLocator('iframe[title="Page under review"]').getByText('MOCK A: tabs').isVisible(), 'choosing option Tabs shows its mock in the frame, not only a diagram');

  await page.getByRole('button', { name: 'Compare options' }).click();
  await page.waitForTimeout(400);
  check(await page.frameLocator('iframe[title="Mock of Tabs"]').getByText('MOCK A: tabs').isVisible(), 'Compare shows the mock of the first option');
  check(await page.frameLocator('iframe[title="Mock of Sidebar"]').getByText('MOCK B: sidebar').isVisible(), 'and, side by side, the mock of the second option');
  await page.screenshot({ path: '/tmp/stage-mock-compare.png' });

  await page.locator('[data-item="UI-2"]').getByRole('radio', { name: /^Sidebar/ }).click();
  await page.waitForTimeout(500);
  check(await stage.getByText(/· UI-2/).isVisible(), 'choosing an option of the second item moves the stage to it without Show me');
  check(await page.getByRole('tab', { name: 'Mock' }).getAttribute('aria-selected') === 'true', 'the Mock tab stays chosen on the second item');
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
