// living-docs-exempt — this repo has no docs/features; docs/page-device.md describes shoot. plan-exempt — issue 39
// node e2e/shoot-smoke.mjs   (needs `pnpm run build`; Chromium of Playwright)
// `deciboard shoot` takes a picture of each option as a device shows the page; --write puts it in the round; the board then shows it.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-shoot-'));
const agents = [];
const app = createServer((request, response) => {
  agents.push(request.headers['user-agent'] ?? '');
  response.writeHead(200, { 'content-type': 'text/html' });
  response.end('<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><h1 class="title">Reports</h1></body></html>');
});
await new Promise((done) => app.listen(0, '127.0.0.1', done));
const target = `http://127.0.0.1:${app.address().port}/`;
const round = {
  id: 'shoot',
  title: 'Title wording',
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
      question: 'How should the title read?',
      where: 'the heading',
      example: 'Short or long.',
      onScreen: 'The heading changes.',
      target: '.title',
      options: [
        { value: 'short', label: 'Short', ops: [{ op: 'setText', selector: '.title', text: 'Sales' }] },
        { value: 'long', label: 'Long', ops: [{ op: 'setText', selector: '.title', text: 'Quarterly sales report' }] }
      ]
    }
  ]
};
const roundFile = join(work, 'r.round.json');
writeFileSync(roundFile, JSON.stringify(round));
const cli = join(root, 'dist/cli.mjs');
const env = { ...process.env, DECIBOARD_HEADLESS: '1' };
/** The CLI in its own process, asynchronously: the page server of this script lives in this process and must keep answering meanwhile. living-docs-exempt — e2e script. plan-exempt — issue 39 */
const runCli = (args, cwd) =>
  new Promise((done) => {
    const proc = spawn(process.execPath, [cli, ...args], { cwd, env });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk) => (stdout += chunk));
    proc.stderr.on('data', (chunk) => (stderr += chunk));
    proc.on('exit', (status) => done({ status, stdout, stderr }));
  });

const shot = await runCli(['shoot', roundFile, '--target', target, '--device', 'Pixel 5', '--write'], root);
check(shot.status === 0, `shoot exits 0 (${shot.status}) ${shot.status === 0 ? '' : shot.stderr.slice(0, 300)}`);
const summary = shot.status === 0 ? JSON.parse(shot.stdout) : { shots: [] };
check(summary.shots.length === 2 && summary.shots.every((entry) => entry.item === 'UI-1'), `one picture per option (${JSON.stringify(summary.shots.map((entry) => entry.file))})`);
const folder = `${join(work, 'r.round')}.shots`;
const png = (name) => (existsSync(join(folder, name)) ? readFileSync(join(folder, name)) : Buffer.alloc(0));
const first = png(summary.shots[0]?.file ?? 'none.png');
check(first.subarray(1, 4).toString() === 'PNG', 'the file is a PNG');
check(first.readUInt32BE(16) === 1081, `it is as wide as a Pixel 5 draws it, 393 css pixels at ratio 2.75 (${first.readUInt32BE(16)} px)`);
check(agents.some((agent) => agent.includes('Android')), `the page was asked for with the device's user agent (${agents[0]?.slice(0, 60)})`);
const written = JSON.parse(readFileSync(roundFile, 'utf8'));
check(written.items[0].options.every((option) => option.preview?.image?.startsWith('/__rb/shots/') && option.ops?.length === 1), 'the round file now has preview.image on each option, and its ops are still there');
check(written.conflicts !== undefined && written.fidelity === 'real', 'nothing else in the file was changed');
const again = await runCli(['validate', roundFile], root);
check(again.status === 0, `the round with its pictures still validates (${again.status})`);
const unknown = await runCli(['shoot', roundFile, '--target', target, '--device', 'Nokia 3310'], root);
check(unknown.status === 2 && /not a device Playwright knows/.test(unknown.stderr), 'an unknown device is refused with names that exist');
const bare = await runCli(['shoot', roundFile, '--target', target, '--device', 'Pixel 5'], work);
check(bare.status === 1 && /npm i -D playwright/.test(bare.stderr), 'where Playwright is not installed it says how, and installs nothing');

const child = spawn(process.execPath, [cli, 'ask', roundFile, '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'], env });
let err = '';
child.stderr.on('data', (chunk) => (err += chunk));
for (let i = 0; i < 100 && !/Board: (\S+)/.test(err); i++) await sleep(100);
const boardUrl = /Board: (\S+)/.exec(err)?.[1];
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  app.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nShoot smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  const origin = new URL(boardUrl).origin;
  const served = await fetch(`${origin}${written.items[0].options[0].preview.image}`);
  check(served.status === 200 && served.headers.get('content-type') === 'image/png', `the board's host serves the picture (${served.status} ${served.headers.get('content-type')})`);
  for (const bad of ['/__rb/shots/..%2fr.round.json', '/__rb/shots/%2e%2e%2f%2e%2e%2fetc%2fpasswd', '/__rb/shots/notes.txt', '/__rb/shots/missing.png']) {
    check((await fetch(`${origin}${bad}`)).status === 404, `${bad} is a 404`);
  }
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  await page.locator('[data-item="UI-1"]').getByRole('radio', { name: /^Long/ }).click();
  await page.locator('img[src*="/__rb/shots/UI-1--long.png"]').waitFor({ timeout: 5000 });
  const size = await page.locator('img[src*="/__rb/shots/UI-1--long.png"]').evaluate((img) => img.naturalWidth);
  check(size === 1081, `choosing an option shows its picture in the frame (loaded, ${size} px wide)`);
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
