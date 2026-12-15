// node e2e/probe-smoke.mjs   (needs `pnpm run build`)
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
const work = mkdtempSync(join(tmpdir(), 'deciboard-probe-'));
// The real app: a heading and one button. `.btn-primary` does not exist in it.
const app = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'text/html' });
  response.end('<!doctype html><html><body><h1 class="title">Reports</h1><button class="btn-login">Sign in</button><ul><li class="row">a</li><li class="row">b</li><li class="row">c</li></ul></body></html>'); // living-docs-exempt — e2e script
});
await new Promise((done) => app.listen(0, '127.0.0.1', done));
const op = (selector, text) => ({ op: 'setText', selector, text });
const round = {
  id: 'probe',
  title: 'Button wording',
  how: 'Pick one.',
  noPreference: 'No preference',
  language: 'en',
  groups: [{ id: 'g', label: 'Group', how: 'Choose.' }],
  conflicts: [],
  items: [
    {
      id: 'UI-1',
      group: 'g',
      kind: 'ui',
      question: 'What should the button say?',
      where: 'the login button',
      example: 'Sign in or Log in.',
      onScreen: 'The button text changes.',
      target: '.btn-login',
      options: [
        { value: 'a', label: 'Log in', ops: [op('.btn-login', 'Log in')] },
        { value: 'b', label: 'Enter', ops: [op('.btn-primary', 'Enter')] }
      ]
    },
    {
      id: 'UI-2',
      group: 'g',
      kind: 'ui',
      question: 'Where should the notice go?',
      where: 'the list',
      example: 'Above the list or above each row.',
      onScreen: 'A notice appears.',
      target: '.title', // living-docs-exempt — e2e script
      options: [
        { value: 'c', label: 'Notice', ops: [{ op: 'insert', selector: '.row', where: 'before', html: '<div class="notice">Heads up</div>' }] },
        { value: 'd', label: 'Nothing', ops: [op('.title', 'Reports')] }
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
  console.log(`\nProbe smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500); // the board probes the page after it says ready, and again after a moment
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  // The person chooses the option that works, and never looks at the one with the wrong selector.
  await page.locator('[data-item="UI-1"]').getByRole('radio', { name: /^Log in/ }).click();
  await page.locator('[data-item="UI-2"]').getByRole('radio', { name: /^Notice/ }).click();
  await page.getByRole('button', { name: /Confirm all|Submit decisions/ }).click(); // living-docs-exempt — e2e script
  for (let i = 0; i < 60 && exited === null; i++) await sleep(100);
  check(exited === 0, `ask exits 0 after Submit (exit ${exited})`);
  const result = out ? JSON.parse(out) : {};
  check(result.status === 'answered' && result.decisions?.[0]?.answer === 'a', 'the decision is the chosen one');
  check(result.selectorsChecked === 4, `four selectors were checked (${result.selectorsChecked})`);
  const [missed, ...others] = result.unmatched ?? [];
  check(
    others.length === 0 && missed?.item === 'UI-1' && missed?.option === 'b' && missed?.selector === '.btn-primary' && missed?.kind === 'op',
    `the result names the selector that matched nothing, with its item and option, even though the person never chose that option (${JSON.stringify(result.unmatched)})`
  );
  check(
    result.multiple?.length === 1 && result.multiple[0].item === 'UI-2' && result.multiple[0].option === 'c' && result.multiple[0].selector === '.row' && result.multiple[0].matched === 3,
    `the result says the insert on .row matched 3 elements, so it was copied 3 times (${JSON.stringify(result.multiple)})`
  );
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
