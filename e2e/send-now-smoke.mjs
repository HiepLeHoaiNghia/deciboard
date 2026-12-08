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

  // The same, on a board that stays open (`open`): the agent is slow or gone, so the person takes the send back.
  const round2 = join(work, 'r2.round.json');
  copyFileSync(source, round2);
  const host = spawn(process.execPath, [cli, 'open', round2], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DECIBOARD_HOME: join(work, 'home2') } });
  let hostOut = '';
  host.stdout.on('data', (d) => (hostOut += d));
  host.stderr.on('data', (d) => (hostOut += d));
  try {
    const url2 = await until(async () => hostOut.match(/Board:\s+(http:\/\/127\.0\.0\.1:\d+\/__rb\/)/)?.[1] ?? null, 'the second board address', 10000);
    const page2 = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await page2.goto(url2, { waitUntil: 'networkidle' });
    await page2.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d) => (d.open = true)));
    const card2 = page2.locator('div[data-item]').first();
    await card2.getByRole('button', { name: /Request change/ }).click();
    await card2.getByRole('button', { name: /Send to the agent now/ }).click();
    await page2.getByRole('button', { name: /waiting for the agent to revise/ }).waitFor();
    const answers2 = round2.replace(/\.json$/, '.answers.json');
    check(JSON.parse(readFileSync(answers2, 'utf8')).status === 'revision-requested', 'open: the request was sent and the board is locked');
    await page2.getByRole('button', { name: 'Undo send' }).click();
    await page2.getByRole('button', { name: /waiting for the agent to revise/ }).waitFor({ state: 'detached' });
    const reopened = JSON.parse(readFileSync(answers2, 'utf8'));
    check(reopened.status === 'in-progress' && reopened.feedback?.length === 1, 'Undo send: the round is open again and the request stays as a draft');
    check(await page2.locator('.rb-submit-btn').isEnabled(), 'the button can send again');
    await card2.getByRole('button', { name: /Withdraw the request/ }).click();
    check((await card2.getByRole('button', { name: /Send to the agent now/ }).count()) === 0, 'the request can now be withdrawn');
  } finally {
    host.kill();
  }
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
