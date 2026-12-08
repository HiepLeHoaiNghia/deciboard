// node e2e/share-link-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — e2e script; docs/sharing.md describes the feature.
// The person makes a link on the board, a visitor (a request with the public Host) gets in with it, the person stops it, the visitor is out.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-share-'));
const roundFile = join(work, 'r.round.json');
copyFileSync(join(root, 'e2e/fixtures/api-style.round.json'), roundFile);
const PUBLIC = 'https://decide.example.com';
const child = spawn(process.execPath, [join(root, 'dist/cli.mjs'), 'ask', roundFile, '--no-open', '--public-url', PUBLIC], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, DECIBOARD_HOME: join(work, 'home'), DECIBOARD_HEADLESS: '1' }
});
let err = '';
child.stderr.on('data', (chunk) => (err += chunk));
for (let i = 0; i < 100 && !/Board: (\S+)/.test(err); i++) await sleep(100);
const boardUrl = /Board: (\S+)/.exec(err)?.[1];
const port = Number(new URL(boardUrl).port);
const browser = await chromium.launch({ headless: true });

/** A request as the tunnel makes it: the public `Host`. */
const visit = (path, cookie) =>
  new Promise((done, fail) => {
    request({ hostname: '127.0.0.1', port, path, headers: { host: 'decide.example.com', ...(cookie ? { cookie } : {}) } }, (reply) => {
      reply.resume();
      done({ status: reply.statusCode, cookie: String(reply.headers['set-cookie']?.[0] ?? '').split(';')[0] });
    })
      .on('error', fail)
      .end();
  });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nShare link smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  check(boardUrl !== undefined, 'the board started and printed its address');
  check((await visit('/__rb/config')).status === 401, 'the public address is closed without a link');
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Share/ }).click();
  await page.getByRole('button', { name: 'Create link' }).click();
  const input = page.getByLabel('Share link');
  await input.waitFor();
  const link = await input.inputValue();
  check(link.startsWith(`${PUBLIC}/s/`), `the panel shows the link (${link.slice(0, 40)}...)`);
  const entered = await visit(new URL(link).pathname);
  check(entered.status === 302 && entered.cookie.startsWith('rb_share='), 'the link becomes a cookie');
  check((await visit('/__rb/config', entered.cookie)).status === 200, 'the visitor reaches the board with it');
  if (process.env.SHARE_SHOT) await page.screenshot({ path: process.env.SHARE_SHOT });
  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await page.getByText(/No link yet/).waitFor();
  check((await visit('/__rb/config', entered.cookie)).status === 401, 'Stop sharing closes it at once, for the visitor already in');
  check((await visit(new URL(link).pathname)).status === 404, 'and the link opens nothing any more');

  // A link made with the CLI, while no board was running, opens this board; `share revoke` closes it.
  const cli = (...args) => execFileSync(process.execPath, [join(root, 'dist/cli.mjs'), ...args], { env: { ...process.env, DECIBOARD_HOME: join(work, 'home') }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const offline = cli('share', 'link', roundFile, '--public-url', PUBLIC, '--expires', 'never', '--access', 'view').trim();
  check(offline.startsWith(`${PUBLIC}/s/`), 'share link prints the address alone');
  const offlineEntered = await visit(new URL(offline).pathname);
  check(offlineEntered.status === 302, 'a link made with no board running opens the board that runs now');
  const listed = cli('share', 'list', roundFile).trim().split('\n');
  check(listed.length === 1 && listed[0].includes('view') && listed[0].includes('never'), `share list shows it (${listed[0]})`);
  check(cli('share', 'revoke', listed[0].split('  ')[0]).includes('Stopped'), 'share revoke stops it');
  check((await visit('/__rb/config', offlineEntered.cookie)).status === 401, 'and the visitor already in is out at once');
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
