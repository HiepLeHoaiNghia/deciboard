// node e2e/show-multi-smoke.mjs   (needs `pnpm run build`)
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-showmulti-'));
// Two tall regions like two options of a UI decision: #opt-a is 605 px high from y=140, #opt-b 702 px high from y=767.
const html = `<!doctype html><html><body style="margin:0;font:16px sans-serif;background:#eee"><div style="height:140px;padding:20px">Header</div>
<section id="opt-a" style="height:605px;background:#cde;margin:0 20px">Option A</section>
<section id="opt-b" style="height:702px;background:#edc;margin:22px 20px 0">Option B</section><div style="height:200px"></div></body></html>`;
const server = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'text/html' });
  response.end(html);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const round = {
  id: 'cmp',
  title: 'Compare two regions',
  how: 'Pick one.',
  noPreference: 'No preference',
  language: 'en',
  groups: [{ id: 'g', label: 'Group', how: 'Choose.' }],
  conflicts: [],
  items: [{ id: 'UI-1', group: 'g', kind: 'ui', question: 'A or B?', where: 'the page', example: 'A or B.', onScreen: 'Two regions.', target: '#opt-a, #opt-b', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }]
};
const roundFile = join(work, 'cmp.round.json');
writeFileSync(roundFile, JSON.stringify(round));
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundFile, `http://127.0.0.1:${server.address().port}/`);
const browser = await chromium.launch({ headless: true });

/** Presses Show me at the window size and says what the page drew: the boxes (top and bottom), the markers and the labels. */
async function showMe(width, height) {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  await page.getByRole('button', { name: 'Show me' }).first().click();
  await page.waitForTimeout(700);
  const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
  const read = () =>
    frame.evaluate(() => {
      const layer = document.querySelector('[data-review-layer]');
      return {
        boxes: [...layer.querySelectorAll('div')].map((box) => {
          const rect = box.getBoundingClientRect();
          return { top: Math.round(rect.top), bottom: Math.round(rect.bottom) };
        }),
        more: [...layer.querySelectorAll('[data-review-more]')].map((marker) => marker.textContent),
        labels: layer.querySelectorAll('b:not([data-review-more])').length,
        view: innerHeight
      };
    });
  return { frame, read, first: await read() };
}

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nShow me multi-match smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  for (const [width, height] of [[1365, 768], [1568, 940]]) {
    const { first } = await showMe(width, height);
    check(first.boxes.length === 2, `${width}x${height}: both regions are outlined (${first.boxes.length} boxes)`);
    const [a, b] = first.boxes;
    check(a && a.bottom - a.top === 605, `${width}x${height}: the first region is outlined whole (605 px, got ${a ? a.bottom - a.top : 'none'})`);
    check(b && b.bottom - b.top === 702, `${width}x${height}: the second keeps its real height, so its edge is out of sight and the outline reads as "continues" (702 px, got ${b ? b.bottom - b.top : 'none'})`);
    check(first.labels === 1, `${width}x${height}: one label, for the first region`);
  }
  const small = await showMe(1100, 500);
  check(small.first.boxes.length === 1, 'a window too small for both: only the region in sight is outlined');
  check(small.first.more.length === 1 && small.first.more[0].includes('1 more'), `a marker says one more is out of sight ("${small.first.more[0] ?? ''}")`);
  await small.frame.locator('[data-review-more]').first().click();
  await small.frame.waitForTimeout(500);
  const after = await small.read();
  check(after.boxes.length === 1 && after.more.some((text) => text.includes('\u2191')), 'pressing the marker scrolls the other region into view, and the first is now the one marked above');
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
