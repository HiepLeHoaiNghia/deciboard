// node e2e/send-now-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md describes what this proves.
// One change request, on an item, with the other items untouched: it can be sent from the card at once, the agent gets `revision-requested`,
// and the board is locked (no choice, no Confirm all) until the agent presents the round again.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, until } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const cli = join(root, 'dist/cli.mjs');
const source = join(root, 'e2e/fixtures/sample.round.json');
const work = mkdtempSync(join(tmpdir(), 'deciboard-sendnow-'));
const round = join(work, 'r.round.json');
copyFileSync(source, round);
const answersPath = round.replace(/\.json$/, '.answers.json');
const fileOf = () => JSON.parse(readFileSync(answersPath, 'utf8'));

const child = spawn(process.execPath, [cli, 'ask', round, '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DECIBOARD_HOME: join(work, 'home') } });
let out = '';
let code = null;
child.stdout.on('data', (d) => (out += d));
child.stderr.on('data', (d) => (out += d));
child.on('exit', (c) => (code = c));
const browser = await chromium.launch({ headless: true });

try {
  const url = await until(async () => out.match(/Board:\s+(http:\/\/127\.0\.0\.1:\d+\/__rb\/)/)?.[1] ?? null, 'the board address', 10000);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d) => (d.open = true)));
  const first = page.locator('div[data-item]').first();
  const id = await first.getAttribute('data-item');

  const bar = page.locator('.rb-submit-btn');
  check(await bar.isDisabled(), 'with nothing done the button under the progress bar is off');
  check((await first.getByRole('button', { name: /Send to the agent now/ }).count()) === 0, 'a card with no request has no "Send to the agent now"');

  await first.getByRole('button', { name: /Request change/ }).click();
  check(await bar.isEnabled(), 'one request is enough: the bar button opens while every other item is unanswered');
  const send = first.getByRole('button', { name: /Send to the agent now/ });
  check(await send.isVisible(), 'the card with the request has "Send to the agent now"');
  await send.click();

  const returned = await until(() => (code !== null ? code : null), 'ask returns', 10000);
  check(returned === 6, `the agent gets the request at once: ask exits 6 (got ${returned})`);
  const file = fileOf();
  check(file.status === 'revision-requested' && file.feedback?.[0]?.item === id, `the file says revision-requested for ${id}`);
  check(file.unanswered.length > 0, 'the other items were not answered, and nothing needed them');

  await page.waitForTimeout(300);
  check(/waiting for the agent to revise/i.test(await bar.innerText()), 'the board says it waits for the agent');
  check(await bar.isDisabled(), 'the button is off: nothing can be confirmed meanwhile');
  check((await first.getByRole('button', { name: /Send to the agent now/ }).count()) === 0, 'the card no longer offers to send');
  const withdraw = first.getByRole('button', { name: /Withdraw the request/ });
  check((await withdraw.count()) === 0 || (await first.locator('[inert]').count()) > 0, 'the request cannot be withdrawn: the card is inert');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  await browser.close();
  child.kill();
  rmSync(work, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nSend-now smoke: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
