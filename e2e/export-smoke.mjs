// node e2e/export-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — this repo has no docs/features; docs/export.md describes what this proves.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist/cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'deciboard-export-e2e-'));
const roundFile = join(work, 'dogfood.round.json');
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
round.items[0].options[1].label = 'Label with <script>alert("x")</script> and "quotes"';
writeFileSync(roundFile, JSON.stringify(round));

const target = await startTestTarget();
const { child, boardUrl } = await startDeciboard(cli, roundFile, target.url);
const browser = await chromium.launch({ headless: true });
const exported = (...args) => spawnSync(process.execPath, [cli, 'export', roundFile, ...args], { encoding: 'utf8' });
const post = (answers) =>
  fetch(`${boardUrl}answers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ answers: Object.fromEntries(Object.entries(answers).map(([id, value]) => [id, { answer: value, note: id === round.items[0].id ? 'a note with <b>markup</b>' : '', timestamp: '2026-11-10T09:00:00.000Z' }])) })
  });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  target.server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nExport smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  // The first three items are answered, with the option whose label is hostile.
  const some = Object.fromEntries(round.items.slice(0, 3).map((entry, at) => [entry.id, entry.options[at === 0 ? 1 : 0].value]));
  check((await post(some)).status === 200, 'three items are answered over HTTP');

  // J1: the HTML record, opened in a real browser that is not allowed to ask the network for anything.
  const out = join(work, 'record.html');
  const made = exported('--format', 'html', '-o', out);
  check(made.status === 0 && made.stdout.includes(out), `export --format html -o writes the file (${made.stdout.trim()})`);
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await context.newPage();
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(`file://${out}`);
  check(requests.every((url) => url.startsWith('file://')), `opening it makes no request but its own file (${requests.length} request)`);
  check((await page.locator('script').count()) === 0, 'there is no script element');
  check((await page.locator('article').count()) === round.items.length, `every item of the round is an article (${await page.locator('article').count()})`);
  const svgs = await page.locator('article svg').evaluateAll((all) => all.map((svg) => svg.getBoundingClientRect().width));
  check(svgs.length > 0 && svgs.every((width) => width > 0), `the diagrams are drawn inline (${svgs.length} svg, all with a width)`);
  check((await page.locator('.banner').count()) === 1, 'the Incomplete banner is there (only three items are answered)');
  const hostile = await page.locator('li', { hasText: 'Label with' }).first().textContent();
  check(hostile?.includes('<script>alert("x")</script>') === true, 'the hostile label is shown as text, not run');
  check((await page.locator('article li.chosen').count()) >= 3, 'the chosen options are marked');
  const raw = readFileSync(out, 'utf8');
  check(!/<script/i.test(raw) && !/https?:\/\//i.test(raw) && !/\son[a-z]+\s*=/i.test(raw), 'the file has no <script, no web address and no event handler');

  // The Markdown record, and a section of it.
  const md = exported('--format', 'md');
  check(md.status === 0 && md.stdout.startsWith('# ') && md.stdout.includes('Incomplete') && md.stdout.includes('&lt;script&gt;'), 'export --format md has the banner and the escaped label');
  const group = round.items[0].group;
  const section = exported('--format', 'md', '--section', group);
  const inGroup = round.items.filter((entry) => entry.group === group).map((entry) => entry.id);
  const others = round.items.filter((entry) => entry.group !== group).map((entry) => entry.id);
  check(section.status === 0 && inGroup.every((id) => section.stdout.includes(`### ${id}`)) && others.every((id) => !section.stdout.includes(`### ${id} `)), `--section ${group} keeps only its ${inGroup.length} items`);
  check(exported('--format', 'md', '--section', 'nope').status === 1, 'an unknown section exits 1');

  // J2: the buttons of the board.
  const boardContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await boardContext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(boardUrl).origin });
  const board = await boardContext.newPage();
  await board.goto(boardUrl, { waitUntil: 'networkidle' });
  // The export is a dialog opened from the floating menu.
  await board.getByRole('button', { name: 'Export' }).click();
  await board.getByRole('button', { name: 'Copy Markdown' }).click();
  const copied = await board.evaluate(() => navigator.clipboard.readText());
  check(copied.startsWith('# ') && copied.includes('Incomplete') && copied.includes(round.items[0].id), 'Copy Markdown puts the Markdown record on the clipboard');
  const [download] = await Promise.all([board.waitForEvent('download'), board.getByRole('button', { name: /Download HTML/ }).click()]);
  check(download.suggestedFilename() === 'decision-record.html', `Download HTML saves decision-record.html (${download.suggestedFilename()})`);
  const saved = readFileSync(await download.path(), 'utf8');
  check(saved.startsWith('<!doctype html>') && !/<script/i.test(saved), 'the downloaded file is the self-contained HTML');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
