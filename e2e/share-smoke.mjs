// node e2e/share-smoke.mjs   (needs `pnpm run build`)
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

// The fake `gh` below is a script with a shebang, which Windows cannot run as a program: this smoke is for Linux and macOS.
if (process.platform === 'win32') {
  console.log('SKIP  share-smoke needs a shebang script as gh (Linux and macOS only)');
  process.exit(0);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist/cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'deciboard-share-e2e-'));
const bin = join(work, 'bin');
const log = join(work, 'gh.log');
const copy = join(work, 'gist-file.html');
mkdirSync(bin);
// A gh that writes down what it was asked and answers like the real one would.
writeFileSync(
  join(bin, 'gh'),
  `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
if (args[0] === 'api') { console.log('octo'); process.exit(0); }
if (args[0] === 'gist') { const file = args.find((a) => a.endsWith('.html')); fs.copyFileSync(file, ${JSON.stringify(copy)}); console.log('https://gist.github.com/octo/abc123'); process.exit(0); }
process.exit(1);
`
);
chmodSync(join(bin, 'gh'), 0o755);

const roundFile = join(work, 'dogfood.round.json');
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
writeFileSync(roundFile, JSON.stringify(round));
const answered = Object.fromEntries(round.items.map((entry) => [entry.id, entry.options[0].value]));
// A real answers file, so the snapshot has something to show.
writeFileSync(
  join(work, 'dogfood.round.answers.json'),
  JSON.stringify({
    round: round.id,
    status: 'answered',
    updatedAt: '2026-11-10T09:00:00.000Z',
    answers: round.items.map((entry) => ({ round: round.id, item: entry.id, answer: answered[entry.id], label: entry.options[0].label, note: '', timestamp: '2026-11-10T09:00:00.000Z' })),
    unanswered: [],
    problems: []
  })
);

const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` };
const share = (...args) => spawnSync(process.execPath, [cli, 'share', roundFile, ...args], { env, encoding: 'utf8', input: '', cwd: work });
const ghCalls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);

async function finish(browser) {
  await browser?.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nShare smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

let browser;
try {
  // J1: a file is the default, and gh is not called.
  const out = join(work, 'snapshot.html');
  const first = share('-o', out);
  check(first.status === 0 && first.stdout.includes(out) && /read-only/i.test(first.stdout), `share -o writes the file and says it is read-only (${first.stdout.trim().split('\n')[0]})`);
  check(ghCalls().length === 0, 'without --gist, gh is never run');
  browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext()).newPage();
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(`file://${out}`);
  check(requests.every((url) => url.startsWith('file://')), `the snapshot opened makes no request but its own file (${requests.length})`);
  check((await page.locator('script').count()) === 0 && (await page.locator('meta[name="deciboard-snapshot"][content="read-only"]').count()) === 1, 'it has no script and says in its head that it is read-only');
  check(/read-only/i.test((await page.locator('footer').textContent()) ?? ''), 'and in its foot');
  const raw = readFileSync(out, 'utf8');
  check(!/\/__rb\/|localhost|127\.0\.0\.1|<script|fetch\s*\(|\bPOST\b/.test(raw), 'the file names no host, no address of this machine, no POST');

  // J2: --gist without a terminal and without --yes does nothing at all.
  const refused = share('--gist');
  check(refused.status === 2 && /--yes/.test(refused.stderr) && ghCalls().length === 0, `--gist with no terminal and no --yes refuses (exit ${refused.status}) and gh is not run`);
  // With --yes: the account is asked, then exactly one gist is made, and it is not public.
  const made = share('--gist', '--yes');
  const calls = ghCalls();
  const gist = calls.filter((call) => call[0] === 'gist');
  check(made.status === 0 && made.stdout.includes('https://gist.github.com/octo/abc123') && /secret/i.test(made.stdout), 'share --gist --yes prints the address and says the gist is secret');
  check(gist.length === 1 && gist[0][1] === 'create' && !gist[0].includes('--public') && !gist[0].includes('-p'), `exactly one gist create, and no --public (${JSON.stringify(gist[0]?.filter((arg) => !arg.endsWith('.html')))})`);
  check(calls[0][0] === 'api', 'the account is asked before the gist is made');
  const shared = existsSync(copy) ? readFileSync(copy, 'utf8') : '';
  check(shared.startsWith('<!doctype html>') && !/<script/i.test(shared), 'the file that went to gh was the self-contained snapshot');
  check(!existsSync(gist[0].find((arg) => arg.endsWith('.html')) ?? ''), 'and the temporary file is gone afterwards');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
await finish(browser);
