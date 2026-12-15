// living-docs-exempt — this repo has no docs/features; docs/item-steps.md describes the steps. plan-exempt — a small part of issue 15
// node e2e/steps-smoke.mjs   (needs `pnpm run build`)
// A single-page app whose state has no address: a search box and a sort button. The item's steps type in the box and press the button;
// the operations of the chosen option must land on the list those steps made, in the page the board shows.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-steps-'));
const page = `<!doctype html><html><body>
<input id="q" type="text" placeholder="search"><button id="newest">Newest first</button><ul id="list"></ul>
<script>
const all = ['giao hang A', 'don hang B', 'giao hang C'];
let word = '';
let newest = false;
const draw = () => {
  const rows = all.filter((text) => text.includes(word));
  if (newest) rows.reverse();
  document.getElementById('list').innerHTML = rows.map((text) => '<li class="row">' + text + '</li>').join('');
};
document.getElementById('q').addEventListener('input', (event) => { word = event.target.value; draw(); });
document.getElementById('newest').addEventListener('click', () => { newest = !newest; draw(); });
draw();
</script></body></html>`;
const app = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'text/html' });
  response.end(page);
});
await new Promise((done) => app.listen(0, '127.0.0.1', done));
const round = {
  id: 'steps',
  title: 'Mark the first row',
  how: 'Pick one.',
  noPreference: 'No preference',
  language: 'en',
  fidelity: 'real',
  groups: [{ id: 'g', label: 'Group', how: 'Choose.' }],
  conflicts: [],
  items: [
    {
      id: 'UI-1',
      group: 'g',
      kind: 'ui',
      question: 'How should the first search result look?',
      where: 'the list after searching "giao", newest first',
      example: 'Marked or not.',
      onScreen: 'The first row says MARKED.',
      target: '#list',
      steps: [{ type: '#q', text: 'giao' }, { click: '#newest' }],
      options: [
        { value: 'a', label: 'Marked', ops: [{ op: 'setText', selector: '.row:first-child', text: 'MARKED' }] },
        { value: 'b', label: 'Hidden', ops: [{ op: 'hide', selector: '.row' }] }
      ]
    }
  ]
};
const roundFile = join(work, 'r.round.json');
writeFileSync(roundFile, JSON.stringify(round));
const child = spawn(process.execPath, [join(root, 'dist/cli.mjs'), 'ask', roundFile, '--no-open', '--target', `http://127.0.0.1:${app.address().port}/`], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
let err = '';
let exited = null;
child.stdout.on('data', (chunk) => (out += chunk));
child.stderr.on('data', (chunk) => (err += chunk));
child.on('exit', (code) => (exited = code));
for (let i = 0; i < 100 && !/Board: (\S+)/.test(err); i++) await sleep(100);
const boardUrl = /Board: (\S+)/.exec(err)?.[1];
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  app.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nSteps smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  const board = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await board.goto(boardUrl, { waitUntil: 'networkidle' });
  const frame = board.frameLocator('iframe[title="Page under review"]');
  await frame.locator('.row').first().waitFor();
  check((await frame.locator('.row').count()) === 3, 'before the person does anything the page shows all 3 rows: the steps have not run');
  await board.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  await board.locator('[data-item="UI-1"]').getByRole('radio', { name: /^Marked/ }).click();
  let rows = [];
  for (let i = 0; i < 50; i++) {
    rows = await frame.locator('.row').allTextContents();
    if (rows[0] === 'MARKED') break;
    await sleep(100);
  }
  check(rows.length === 2, `the steps typed "giao" in the search box: 2 rows are left (${JSON.stringify(rows)})`);
  check(rows[0] === 'MARKED' && rows[1] === 'giao hang A', `the click sorted newest first, and the operation marked the first row of THAT list (${JSON.stringify(rows)})`);
  check((await frame.locator('#q').inputValue()) === 'giao', 'the search box holds what the step typed');
  await board.locator('[data-item="UI-1"]').getByRole('radio', { name: /^Hidden/ }).click();
  await sleep(600);
  check((await frame.locator('.row:visible').count()) === 0, 'another option applies on the same state: the steps are not run again, the rows are hidden');
  check((await frame.locator('#q').inputValue()) === 'giao', 'the state is the same (the steps ran once)');
  await board.locator('[data-item="UI-1"]').getByRole('radio', { name: /^Marked/ }).click();
  await board.getByRole('button', { name: /Confirm all|Submit decisions/ }).click();
  for (let i = 0; i < 60 && exited === null; i++) await sleep(100);
  check(exited === 0, `ask exits 0 after Submit (exit ${exited})`);
  const result = out ? JSON.parse(out) : {};
  check(result.decisions?.[0]?.answer === 'a', 'the decision is the chosen one');
  check(Array.isArray(result.unmatched) && result.unmatched.length === 0, `every selector, the steps' too, matched (${JSON.stringify(result.unmatched)})`);
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
