// node e2e/follow-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — this repo has no docs/features; docs/sharing.md and README describe nothing here, the outline is a board feature.
// The outline of a highlight stays on its element when the page moves it without any event the page script could listen to
// (a CSS animation), and when the window is resized: the box and the element agree to within the width of the outline.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-follow-'));

// A page whose card is sized by the window (so a resize moves it) and slides by itself (no event says so).
const html = `<!doctype html><meta charset="utf-8"><title>follow</title>
<style>
  body { margin: 0; font-family: sans-serif; }
  .card { position: relative; margin: 80px 0 0 10vw; width: 40vw; height: 120px; background: #def; }
  .slide { animation: slide 1.2s ease-in-out infinite alternate; }
  @keyframes slide { from { transform: translateX(0); } to { transform: translateX(180px); } }
</style>
<div class="card" id="card">the card</div>`;
const server = createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY' });
  res.end(html);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const target = `http://127.0.0.1:${server.address().port}/`;

const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/api-style.round.json'), 'utf8'));
// A UI item (a decision about the page), with a highlight on the card.
const item = round.items[0];
item.kind = 'ui';
delete item.diagram;
for (const option of item.options) delete option.diagram;
item.target = '#card';
item.highlight = { selector: '#card', label: 'the card' };
const roundPath = join(work, 'follow.round.json');
writeFileSync(roundPath, JSON.stringify(round));
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundPath, target);
const browser = await chromium.launch({ headless: true });

/** In the frame of the page: the largest distance between the outline and the element over the next `frames` frames, from the second one. */
const drift = (frame, frames) =>
  frame.evaluate(
    (count) =>
      new Promise((done) => {
        let worst = 0;
        let seen = 0;
        const sample = () => {
          const layer = document.querySelector('[data-review-layer]');
          const box = layer && Array.from(layer.children).find((node) => node.tagName === 'DIV');
          const card = document.getElementById('card').getBoundingClientRect();
          if (box && seen > 1) {
            const own = box.getBoundingClientRect();
            worst = Math.max(worst, Math.abs(own.left - card.left), Math.abs(own.top - card.top), Math.abs(own.width - card.width), Math.abs(own.height - card.height));
          } else if (!box && seen > 1) {
            worst = Infinity;
          }
          seen += 1;
          if (seen < count) requestAnimationFrame(sample);
          else done(worst);
        };
        requestAnimationFrame(sample);
      }),
    frames
  );

try {
  check(Boolean(boardUrl), 'the board opened on the page');
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d) => (d.open = true)));
  await page.getByRole('checkbox', { name: /Highlight where the card is used/ }).first().check();
  const frame = await (async () => {
    for (let i = 0; i < 60; i += 1) {
      const found = page.frames().find((candidate) => candidate !== page.mainFrame() && candidate.url().startsWith('http://127.0.0.1'));
      if (found && (await found.evaluate(() => Boolean(document.querySelector('[data-review-layer] div'))).catch(() => false))) return found;
      await page.waitForTimeout(100);
    }
    return null;
  })();
  check(Boolean(frame), 'the outline is drawn on the page in the board');
  if (!frame) throw new Error('no outline');

  const still = await drift(frame, 10);
  check(still <= 3, `at rest the outline sits on the element (off by ${Math.round(still * 10) / 10}px)`);

  // The window changes size: the card moves and grows with it, and the outline must have followed within a frame or two.
  await page.setViewportSize({ width: 1000, height: 700 });
  const resized = await drift(frame, 40);
  check(resized <= 12, `after the window was resized the outline follows (worst ${Math.round(resized * 10) / 10}px over 40 frames)`);
  await page.waitForTimeout(300);
  const settled = await drift(frame, 10);
  check(settled <= 3, `and it settles on the element (off by ${Math.round(settled * 10) / 10}px)`);

  // The page moves the element by itself: there is no scroll, resize or change of the markup to tell the script.
  await frame.evaluate(() => document.getElementById('card').classList.add('slide'));
  await page.waitForTimeout(150);
  const sliding = await drift(frame, 90);
  check(sliding <= 6, `while the page slides the element by itself the outline stays on it (worst ${Math.round(sliding * 10) / 10}px over 90 frames)`);
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  await browser.close();
  child.kill('SIGINT');
  server.close();
  rmSync(work, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nFollow smoke: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
