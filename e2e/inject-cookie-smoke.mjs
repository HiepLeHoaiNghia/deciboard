// node e2e/inject-cookie-smoke.mjs   (needs `pnpm run build`)
// Verifies in a real headless Chromium browser under strict CSP (`script-src 'self'`) that:
//   Case A (--inject-cookie): an SPA framed inside the board sees `document.cookie` synchronously in `<head>`,
//                             stays on `/spa` (no redirect to `/login`), and sends the cookie on `fetch('/api/me')`.
//   Case B (--cookie):        plain server-side `--cookie` does NOT emit `Set-Cookie`, so `document.cookie` stays empty
//                             and the SPA redirects to `/login` (preserving HttpOnly SSR isolation).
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
const work = mkdtempSync(join(tmpdir(), 'deciboard-inject-cookie-'));
const JWT = 'eyJhbGciOiJIUzI1NiJ9.smoke-spa==';

const SPA_GUARD_JS = `
(function () {
  var ok = document.cookie.split(';').some(function (part) {
    return part.trim() === 'jwt_access_token=${JWT}';
  });
  if (!ok) {
    window.location.replace('/login');
    return;
  }
  window.addEventListener('DOMContentLoaded', function () {
    document.getElementById('status').textContent = 'Authenticated SPA';
    document.getElementById('seen-cookie').textContent = document.cookie;
    fetch('/api/me')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        document.getElementById('api-cookie').textContent = data.cookie || '';
      });
  });
})();
`;

const app = createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://app').pathname;
  if (path === '/spa-guard.js') {
    res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
    return res.end(SPA_GUARD_JS);
  }
  if (path === '/api/me') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ cookie: req.headers.cookie ?? '' }));
  }
  if (path === '/login') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end('<!doctype html><html><body><h1 id="status">Login Page</h1></body></html>');
  }
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'self'; script-src 'self'"
  });
  res.end(
    '<!doctype html><html><head><script src="/spa-guard.js"></script></head>' +
      '<body><h1 id="status">Loading...</h1><div id="seen-cookie"></div><div id="api-cookie"></div></body></html>'
  );
});
await new Promise((done) => app.listen(0, '127.0.0.1', done));
const targetUrl = `http://127.0.0.1:${app.address().port}/spa`;

const makeRound = (id) => ({
  id,
  title: 'SPA cookie check',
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
      question: 'What should the heading say?',
      where: 'the page heading',
      example: 'Reports or Overview.',
      onScreen: 'The heading changes.',
      target: '#status',
      options: [
        { value: 'a', label: 'Reports', ops: [{ op: 'setText', selector: '#status', text: 'Reports' }] },
        { value: 'b', label: 'Overview', ops: [{ op: 'setText', selector: '#status', text: 'Overview' }] }
      ]
    }
  ]
});

async function startAsk(roundName, extraArgs) {
  const roundFile = join(work, roundName);
  writeFileSync(roundFile, JSON.stringify(makeRound(roundName.replace(/\W+/g, '-'))));
  const child = spawn(
    process.execPath,
    [join(root, 'dist/cli.mjs'), 'ask', roundFile, '--no-open', '--target', targetUrl, ...extraArgs],
    { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DECIBOARD_HEADLESS: '1' } }
  );
  let err = '';
  child.stderr.on('data', (chunk) => (err += chunk));
  for (let i = 0; i < 100 && !/Board: (\S+)/.test(err); i += 1) await sleep(100);
  return { child, boardUrl: /Board: (\S+)/.exec(err)?.[1] };
}

const injectBoard = await startAsk('inject.round.json', ['--inject-cookie', `jwt_access_token=${JWT}`]);
const cookieBoard = await startAsk('cookie.round.json', ['--cookie', `jwt_access_token=${JWT}`]);
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close();
  injectBoard.child.kill('SIGINT');
  cookieBoard.child.kill('SIGINT');
  app.closeAllConnections();
  app.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nInject-cookie smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  // Case A: --inject-cookie
  check(Boolean(injectBoard.boardUrl), `board with --inject-cookie is up (${injectBoard.boardUrl})`);
  const ctxA = await browser.newContext();
  const pageA = await ctxA.newPage();
  await pageA.goto(injectBoard.boardUrl, { waitUntil: 'domcontentloaded' });
  const frameA = pageA.frameLocator('iframe[title="Page under review"]');
  await frameA.locator('#status').filter({ hasNotText: 'Loading...' }).waitFor({ timeout: 8000 });
  const statusA = await frameA.locator('#status').textContent();
  check(statusA === 'Authenticated SPA', `--inject-cookie keeps SPA on /spa under strict CSP (status: "${statusA}")`);
  const seenCookie = await frameA.locator('#seen-cookie').textContent();
  check(Boolean(seenCookie?.includes(`jwt_access_token=${JWT}`)), `document.cookie in <head> holds the injected JWT (${seenCookie})`);
  await frameA.locator('#api-cookie').filter({ hasText: 'jwt_access_token=' }).waitFor({ timeout: 5000 });
  const apiCookie = await frameA.locator('#api-cookie').textContent();
  check(apiCookie === `jwt_access_token=${JWT}`, `SPA fetch('/api/me') sends the injected cookie cleanly without duplication (${apiCookie})`);
  await ctxA.close();

  // Case B: plain --cookie (server-side only)
  check(Boolean(cookieBoard.boardUrl), `board with --cookie is up (${cookieBoard.boardUrl})`);
  const ctxB = await browser.newContext();
  const pageB = await ctxB.newPage();
  await pageB.goto(cookieBoard.boardUrl, { waitUntil: 'domcontentloaded' });
  const frameB = pageB.frameLocator('iframe[title="Page under review"]');
  await frameB.locator('#status').filter({ hasNotText: 'Loading...' }).waitFor({ timeout: 8000 });
  const statusB = await frameB.locator('#status').textContent();
  check(statusB === 'Login Page', `plain --cookie does NOT leak to document.cookie; SPA redirects to /login (status: "${statusB}")`);
  await ctxB.close();
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
