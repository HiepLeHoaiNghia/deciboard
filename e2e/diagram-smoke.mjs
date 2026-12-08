// node e2e/diagram-smoke.mjs   (needs `pnpm run build`)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// A diagram that is tall (five steps down) is limited by the height of the stage, so it shows what filling the stage means. A wide one
// (the dogfood ARCH-1, 904 units wide) is limited by the width of the stage and is panned, not shrunk: the labels stay at 11 px or more.
const work = mkdtempSync(join(tmpdir(), 'deciboard-diagram-'));
const roundFile = join(work, 'diagram.round.json');
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
round.items[0].diagram = 'flow [TB]\nBrowser -> Gateway: HTTPS\nGateway -> Auth: Verify\nAuth -> Core: Allow\nCore -> Store: Write';
writeFileSync(roundFile, JSON.stringify(round));
const target = await startTestTarget();
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundFile, target.url);
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  target.server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nDiagram smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

/** The height of the diagram on screen, the stage, and the smallest text size on screen, in px. */
const measure = (page) =>
  page.evaluate(() => {
    const svg = document.querySelector('.rb-stage-diagram svg');
    const stage = document.querySelector('.rb-stage');
    if (!svg || !stage) return null;
    const sizes = [...svg.querySelectorAll('text')].map((text) => {
      const unit = text.getScreenCTM()?.a ?? 1;
      return Number.parseFloat(text.getAttribute('font-size') ?? '0') * unit;
    });
    return { diagram: svg.getBoundingClientRect().height, stage: stage.getBoundingClientRect().height, smallest: Math.min(...sizes) };
  });

try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.locator('.rb-stage-diagram svg').first().waitFor();
  await page.waitForTimeout(300);

  // J1: the diagram fills the stage, and no label is drawn smaller than 11 px.
  const sized = await measure(page);
  check(sized !== null, 'the first item shows a diagram in the stage');
  if (sized) {
    const share = sized.diagram / sized.stage;
    check(share >= 0.6, `the diagram is ${Math.round(sized.diagram)} px of a ${Math.round(sized.stage)} px stage (${Math.round(share * 100)}%), at least 60%`);
    check(sized.smallest >= 11, `the smallest label is ${sized.smallest.toFixed(1)} px, at least 11`);
  }

  // J2: the question is not repeated above the diagram; the item id still is.
  check((await page.locator('.rb-stage-diagram h2').count()) === 0, 'there is no heading with the question above the diagram');
  check(await page.getByText(/Live Architecture & Data Flow · ARCH-1/).isVisible(), 'the item id is still above the diagram');

  // J3: Compare shows two diagrams with at least one mark and a legend; going back shows one.
  const toggle = page.getByRole('button', { name: 'Compare options' });
  check(await toggle.isVisible(), 'the Compare button is there for an item whose options have diagrams');
  await toggle.click();
  check((await page.locator('.rb-stage-diagram svg').count()) === 2, 'Compare shows two diagrams');
  const marks = await page.locator('.rb-stage-diagram .deci-mark').count();
  check(marks >= 1, `at least one mark is drawn (${marks})`);
  const symbols = await page.locator('.rb-stage-diagram .deci-mark text').allTextContents();
  check(symbols.every((symbol) => ['+', '−', '~'].includes(symbol)), `each mark carries a symbol, not only a colour (${symbols.join(' ')})`);
  check((await page.getByRole('status').filter({ hasText: /added|No difference/ }).count()) >= 1, 'the summary says what differs');
  const small = await measure(page);
  // 10, not 11: two diagrams share the stage, and the fonts of Linux and Windows are a little wider than the ones of macOS (10.5 px there).
  check(small !== null && small.smallest >= 10, `in Compare the smallest label is ${small?.smallest.toFixed(1)} px, at least 10`);
  await toggle.click();
  check((await page.locator('.rb-stage-diagram svg').count()) === 1, 'Compare off shows one diagram again');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
