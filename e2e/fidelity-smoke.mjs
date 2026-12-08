// node e2e/fidelity-smoke.mjs   (needs `pnpm run build`)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';
import { build } from 'vite';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const need = createRequire(import.meta.url);
const work = mkdtempSync(join(tmpdir(), 'deciboard-fidelity-'));

// A real React app: a heading that React can re-mount, a list it re-renders, and buttons that do both.
writeFileSync(
  join(work, 'app.jsx'),
  `import { useState } from 'react';
import { createRoot } from 'react-dom/client';
function Header({ n }) { return <h1 className="title">Reports {n}</h1>; }
function App() {
  const [n, setN] = useState(0);
  const [mounted, setMounted] = useState(0);
  const [items, setItems] = useState(['a', 'b']);
  return (
    <div className="app">
      <Header key={mounted} n={n} />
      <ul className="list">{items.map((item) => <li key={item}>{item}</li>)}</ul>
      <button className="tick" onClick={() => setN(n + 1)}>tick</button>
      <button className="remount" onClick={() => setMounted(mounted + 1)}>remount</button>
      <button className="more" onClick={() => setItems([...items, 'c'])}>more</button>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<App />);
`
);
const bundle = await build({
  configFile: false,
  logLevel: 'silent',
  root: work,
  define: { 'process.env.NODE_ENV': '"production"' },
  resolve: {
    alias: {
      'react/jsx-runtime': need.resolve('react/jsx-runtime'),
      'react-dom/client': need.resolve('react-dom/client'),
      react: need.resolve('react')
    }
  },
  esbuild: { jsx: 'automatic' },
  build: { write: false, minify: false, rollupOptions: { input: join(work, 'app.jsx'), output: { format: 'iife' } } }
});
const script = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;

// The app is behind a login: without the session cookie it answers a login page and no app.
const documentCookies = [];
const app = createServer((request, response) => {
  if (request.url === '/app.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    response.end(script);
    return;
  }
  documentCookies.push(request.headers.cookie ?? '');
  const signedIn = (request.headers.cookie ?? '').includes('sid=dev123');
  response.writeHead(200, { 'content-type': 'text/html' });
  response.end(
    signedIn
      ? '<!doctype html><html><body><div id="root"></div><script src="/app.js"></script></body></html>'
      : '<!doctype html><html><body><h1 class="login">Please sign in</h1></body></html>'
  );
});
await new Promise((done) => app.listen(0, '127.0.0.1', done));

const round = {
  id: 'fidelity',
  title: 'Reports heading and a promo',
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
      question: 'How should the reports page start?',
      where: 'the top of the reports page',
      example: 'A new heading and a promo line above the list.',
      onScreen: 'The heading changes and a promo line appears above the list.',
      target: '.title',
      options: [
        {
          value: 'promo',
          label: 'Weekly heading with a promo',
          ops: [
            { op: 'setText', selector: '.title', text: 'Weekly reports' },
            { op: 'insert', selector: '.list', where: 'before', html: '<div class="promo">Free shipping</div>' }
          ]
        },
        { value: 'plain', label: 'Keep it plain', ops: [{ op: 'addClass', selector: '.app', className: 'plain' }] }
      ]
    }
  ]
};
const roundFile = join(work, 'r.round.json');
writeFileSync(roundFile, JSON.stringify(round));
const child = spawn(
  process.execPath,
  [join(root, 'dist/cli.mjs'), 'ask', roundFile, '--no-open', '--target', `http://127.0.0.1:${app.address().port}/`, '--cookie', 'sid=dev123'],
  { stdio: ['ignore', 'pipe', 'pipe'] }
);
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
  console.log(`\nFidelity smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  await page.goto(boardUrl, { waitUntil: 'networkidle' });
  const frame = page.frameLocator('iframe').first();
  await frame.locator('.app').waitFor({ timeout: 8000 });
  check(true, 'the session cookie reached the app through the proxy: the board shows the app, not its login page');
  check(documentCookies.some((cookie) => cookie.includes('sid=dev123')), 'the app saw the cookie on its document request');
  check((await frame.locator('.login').count()) === 0, 'no login page is shown in the frame');

  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  await page.locator('[data-item="UI-1"]').getByRole('radio', { name: /^Weekly heading/ }).click();
  const title = () => frame.locator('.title').first().textContent();
  const promos = () => frame.locator('.promo').count();
  const beforeList = () => frame.locator('.promo + .list').count();
  await page.waitForTimeout(400);
  check((await title()) === 'Weekly reports', `the option sets the heading text (${await title()})`);
  check((await promos()) === 1 && (await beforeList()) === 1, 'insert added one promo line directly before the list, which the page does not have');

  await frame.locator('.tick').click();
  await page.waitForTimeout(500);
  check((await title()) === 'Weekly reports' && (await promos()) === 1, `after React re-renders the heading, the mock is still there (${await title()}, ${await promos()} promo)`);

  await frame.locator('.remount').click();
  await page.waitForTimeout(1500);
  check((await title()) === 'Weekly reports', `after React re-mounts the heading as a new element, the mock is laid on again (${await title()})`);
  check((await promos()) === 1, `...and there is exactly one promo line, not two (${await promos()})`);

  await frame.locator('.more').click();
  await page.waitForTimeout(500);
  check((await frame.locator('.list li').count()) === 3 && (await promos()) === 1, 'after React adds a list item, the list has 3 items and still one promo line');

  await page.locator('[data-item="UI-1"]').getByRole('radio', { name: /^Keep it plain/ }).click();
  await page.waitForTimeout(500);
  check((await promos()) === 0 && (await title()) !== 'Weekly reports', `choosing the other option takes the promo line and the new text away (${await promos()} promo, "${await title()}")`);
  await page.locator('[data-item="UI-1"]').getByRole('radio', { name: /^Weekly heading/ }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /Confirm all|Submit decisions/ }).click(); // living-docs-exempt — e2e script
  for (let i = 0; i < 60 && exited === null; i++) await sleep(100);
  check(exited === 0, `ask exits 0 after Submit (exit ${exited})`);
  const result = out ? JSON.parse(out) : {};
  check(result.decisions?.[0]?.answer === 'promo', 'the decision is the chosen one');
  check(Array.isArray(result.unmatched) && result.unmatched.length === 0, `every selector of the round matched the real app (${JSON.stringify(result.unmatched)})`);
  check(!out.includes('sid=dev123') && !err.includes('sid=dev123'), 'the cookie value is not printed on stdout or stderr');
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
