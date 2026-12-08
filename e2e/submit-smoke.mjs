// node e2e/submit-smoke.mjs   (needs `pnpm run build`)
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-submit-'));
const roundFile = join(work, 'r.round.json');
copyFileSync(join(root, 'e2e/fixtures/api-style.round.json'), roundFile);
const child = spawn(process.execPath, [join(root, 'dist/cli.mjs'), 'ask', roundFile, '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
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
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nSubmit smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  const submit = page.getByRole('button', { name: /Confirm all|Submit decisions/ }); // living-docs-exempt — e2e script
  check(await submit.isDisabled(), 'Submit is disabled while an item has no choice');
  await page.getByRole('radio').first().click();
  await sleep(1800);
  check(await submit.isEnabled(), 'Submit is enabled once every item has a choice');
  check(exited === null, 'ask is still waiting although every item has a choice');
  check(JSON.parse(readFileSync(join(work, 'r.round.answers.json'), 'utf8')).status === 'in-progress', 'the answers file is a draft (in-progress) until Submit');
  await submit.click();
  for (let i = 0; i < 60 && exited === null; i++) await sleep(100);
  check(exited === 0, `ask exits 0 after Submit (exit ${exited})`);
  const result = out ? JSON.parse(out) : {};
  check(result.status === 'answered' && result.decisions?.length === 1, 'the JSON on stdout says answered and carries the submitted decision');
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
