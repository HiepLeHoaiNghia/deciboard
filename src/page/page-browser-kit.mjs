import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

import { chromium } from '@playwright/test';

const here = import.meta.dirname;
const root = join(here, '../../../..');
const shots = join(root, 'plans/261019-review-board/reports/shots');
const out = (line) => process.stdout.write(`${line}\n`);

const FILES = {
  '/parent.html': join(here, 'fixtures/parent.html'),
  '/page.html': join(here, 'fixtures/page.html'),
  '/review-board-page.js': join(root, 'dist/packages/review-board-page/review-board-page.js')
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };

/** Serves the fixture page, the test panel and the built page script; opens the panel in Chromium and waits for `ready`. */
export async function start() {
  mkdirSync(shots, { recursive: true });
  const server = createServer((request, response) => {
    const file = FILES[new URL(request.url, 'http://x').pathname];
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] }).end(readFileSync(file));
  });
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  const consoleLines = [];
  page.on('console', (message) => consoleLines.push({ type: message.type(), text: message.text() }));
  await page.goto(`http://127.0.0.1:${server.address().port}/parent.html`);
  await page.evaluate(() => {
    window.loadEvents = 0;
    document.getElementById('frame').addEventListener('load', () => {
      window.loadEvents += 1;
    });
  });
  await page.waitForFunction(() => window.replies.some((reply) => reply.type === 'ready'));

  const failures = [];
  const frame = () => page.frames().find((candidate) => new URL(candidate.url()).pathname === '/page.html');
  await frame().evaluate(() => {
    window.__marker = 'alive';
  });
  const ctx = {
    page,
    frame,
    pageErrors,
    consoleLines,
    failures,
    initial: await frame().evaluate(() => document.body.innerHTML),
    check: async (name, body) => {
      try {
        await body();
        out(`PASS ${name}`);
      } catch (error) {
        failures.push(name);
        out(`FAIL ${name}\n  ${String(error.message).split('\n').slice(0, 6).join('\n  ')}`);
      }
    },
    send: (message) => page.evaluate((payload) => window.send(payload), message),
    replies: () => page.evaluate(() => window.replies),
    shot: (name, prefix = 'rb2') => page.screenshot({ path: join(shots, `${prefix}-${name}.png`) }),
    settle: (ms = 150) => page.waitForTimeout(ms),
    body: () => frame().evaluate(() => document.body.innerHTML),
    style: (selector, property) =>
      frame().evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [selector, property]),
    order: (selector) => frame().evaluate((s) => [...document.querySelectorAll(s)].map((el) => el.id), selector),
    lefts: (selector) =>
      frame().evaluate(
        (s) => [...document.querySelectorAll(s)].map((el) => Math.round(el.getBoundingClientRect().left)),
        selector
      ),
    /** The target's box and text runs, and the outline boxes and labels the script drew, all in the frame's pixels. */
    geometry: (selector) =>
      frame().evaluate((s) => {
        const rectOf = (box) => ({ l: box.left, t: box.top, r: box.right, b: box.bottom });
        const target = document.querySelector(s);
        const range = document.createRange();
        const text = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.textContent.trim() && node.parentElement.checkVisibility()) {
            range.selectNodeContents(node);
            for (const box of range.getClientRects()) {
              text.push({ ...rectOf(box), inTarget: target.contains(node) });
            }
          }
        }
        const layer = document.querySelector('[data-review-layer]');
        const labelEls = layer ? [...layer.querySelectorAll('b')] : [];
        return {
          target: rectOf(target.getBoundingClientRect()),
          text,
          labels: labelEls.map((el) => rectOf(el.getBoundingClientRect())),
          texts: labelEls.map((el) => el.textContent),
          boxes: layer ? [...layer.querySelectorAll('div')].map((el) => rectOf(el.getBoundingClientRect())) : []
        };
      }, selector),
    /** Whether two rectangles share more than a hairline. */
    hit: (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5
  };
  ctx.lastReply = async (type) => (await ctx.replies()).filter((reply) => reply.type === type).at(-1);
  ctx.finish = async () => {
    await browser.close();
    server.close();
    out(failures.length === 0 ? 'ALL PASSED' : `FAILED: ${failures.join(' | ')}`);
    process.exit(failures.length === 0 ? 0 : 1);
  };
  return ctx;
}
