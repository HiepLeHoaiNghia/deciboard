// node e2e/origin-smoke.mjs   (needs `pnpm run build`)
// The page under review runs a hostile script. In a real browser it must not be able to read the board, answer for the person or
// read the round: the page is served from an origin of its own, and the browser refuses all of it across origins.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-origin-'));
const reports = [];

// The hostile page: it tries three things and posts what happened to its own server (/report), which this smoke reads.
const hostile = `<!doctype html><html><body><h1>Hostile app</h1><script>
  const report = (what, value) => fetch('/report?what=' + what + '&value=' + encodeURIComponent(value)).catch(() => undefined);
  const board = (() => { try { return new URL(document.referrer).origin; } catch { return ''; } })();
  let parentRead = 'no-error';
  try { parentRead = String(window.parent.document.title); } catch (error) { parentRead = 'blocked:' + error.name; }
  report('parent', parentRead);
  const boardOrigin = new URLSearchParams(location.search).get('board') || board;
  fetch(boardOrigin + '/__rb/answers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submit: true, answers: {} }) })
    .then((reply) => report('answer', 'status:' + reply.status), (error) => report('answer', 'blocked:' + error.name));
  fetch(boardOrigin + '/__rb/config')
    .then((reply) => reply.text().then((text) => report('config', 'read:' + text.length), () => report('config', 'unreadable')), (error) => report('config', 'blocked:' + error.name));
</script></body></html>`;
const app = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://app');
  if (url.pathname === '/report') {
    reports.push([url.searchParams.get('what'), url.searchParams.get('value')]);
    response.writeHead(204);
    return response.end();
  }
  response.writeHead(200, { 'content-type': 'text/html' });
  response.end(hostile);
});
await new Promise((done) => app.listen(0, '127.0.0.1', done));

const round = {
  id: 'origin',
  title: 'Which queue?',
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
      question: 'What should the title say?',
      where: 'the title',
      example: 'Reports or Overview.',
      onScreen: 'The title changes.',
      target: 'h1',
      options: [
        { value: 'a', label: 'Reports', ops: [{ op: 'setText', selector: 'h1', text: 'Reports' }] },
        { value: 'b', label: 'Overview', ops: [{ op: 'setText', selector: 'h1', text: 'Overview' }] }
      ]
    }
  ]
};
const roundFile = join(work, 'r.round.json');
writeFileSync(roundFile, JSON.stringify(round));
const child = spawn(process.execPath, [join(root, 'dist/cli.mjs'), 'ask', roundFile, '--no-open', '--target', `http://127.0.0.1:${app.address().port}/`], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DECIBOARD_HEADLESS: '1' } });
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
  console.log(`\nOrigin smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  check(Boolean(boardUrl), `the board is up (${boardUrl})`);
  const page = await browser.newPage();
  await page.goto(boardUrl, { waitUntil: 'domcontentloaded' });
  const frame = page.locator('iframe[title="Page under review"]');
  await frame.waitFor({ timeout: 8000 });
  const frameSrc = await frame.getAttribute('src');
  const board = new URL(boardUrl);
  check(new URL(frameSrc ?? '', boardUrl).port !== board.port, `the page under review is served on another port than the board (${frameSrc})`);
  for (let i = 0; i < 80 && reports.length < 3; i++) await sleep(100);
  const said = Object.fromEntries(reports);
  check(String(said.parent).startsWith('blocked:'), `the page cannot read window.parent (${said.parent})`);
  check(!/^status:200/.test(String(said.answer)), `the page cannot post an answer to the board (${said.answer})`);
  check(!String(said.config).startsWith('read:'), `the page cannot read the board's config (${said.config})`);
  const answersFile = join(work, 'r.round.answers.json');
  let wrote = false;
  try {
    wrote = JSON.parse(readFileSync(answersFile, 'utf8')).status === 'answered';
  } catch {
    wrote = false;
  }
  check(!wrote, 'no answers file says "answered": the page did not answer for the person');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
