// node e2e/ask-smoke.mjs   (needs `pnpm run build`; the person is simulated with Playwright; the board address comes from the
// stderr of the ask under test, so no process is ever found by name)
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, until } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cli = resolve(here, '../dist/cli.mjs');
const fixture = join(here, 'fixtures/api-style.round.json');
const work = mkdtempSync(join(tmpdir(), 'deciboard-ask-'));
const browser = await chromium.launch({ headless: true });
const running = new Set();
let roundCount = 0;

/** A private copy of the fixture round in its own folder (so no two journeys share an answers file or a lock). */
function newRound(name = 'r') {
  roundCount += 1;
  const dir = mkdtempSync(join(work, `r${roundCount}-`));
  const path = join(dir, `${name}.round.json`);
  copyFileSync(fixture, path);
  return path;
}

/** Starts `deciboard ask <argv>` as the agent would: separate stdout and stderr, nothing on stdin. */
function ask(argv, cwd = work) {
  const child = spawn(process.execPath, [cli, 'ask', ...argv], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  child.stderr.on('data', (chunk) => (err += chunk));
  const exited = new Promise((done) => child.on('close', (code, signal) => done({ code, signal })));
  running.add(child);
  void exited.then(() => running.delete(child));
  const within = (ms) =>
    Promise.race([exited, new Promise((_, reject) => setTimeout(() => reject(new Error(`ask did not exit within ${ms} ms`)), ms))]);
  return { child, out: () => out, err: () => err, exited: () => within(30000), url: () => err.match(/^Board: (\S+)/m)?.[1] };
}

const boardOf = (a) => until(() => a.url(), 'the board address on stderr', 10000);
const isClosed = (url) => fetch(url).then(() => false, () => true);
const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The person opens the board and chooses an option of API-1 (the label text is the option's label), with an optional note first. */
async function choose(url, label, note) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.locator(`div[data-item="API-1"] label:has-text("${label}")`).click(); // a decision first: only then can it be confirmed or given a note; living-docs-exempt — e2e script
  if (note !== undefined) {
    await page.locator('div[data-item="API-1"]').getByRole('button', { name: /Decided \+ note/ }).click();
    await page.locator('div[data-item="API-1"] .rb-vd-box textarea').fill(note);
    await page.waitForTimeout(400);
  }
  await page.getByRole('button', { name: /Confirm all|Submit decisions/ }).click(); // the person decides, then submits (#53) living-docs-exempt — e2e script
  await page.waitForTimeout(1000);
  await page.close();
}

async function finish() {
  for (const child of running) child.kill('SIGKILL');
  await browser.close().catch(() => {});
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nAsk smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  console.log('\nE1 main path: ask, the person chooses, the decisions come back');
  const r1 = newRound('main');
  const a1 = ask([r1, '--no-open']);
  const url1 = await boardOf(a1);
  check(a1.err().split('\n')[0].startsWith('Board: http://127.0.0.1:'), 'E1 the first stderr line is "Board: <url>"');
  check(a1.out() === '', 'E1 nothing on stdout while waiting');
  await choose(url1, 'GraphQL');
  const x1 = await a1.exited();
  const j1 = parse(a1.out());
  check(x1.code === 0, `E1 exit 0 (got ${x1.code})`);
  check(j1 !== undefined, 'E1 stdout parses as ONE JSON document, as a whole');
  check(j1?.status === 'answered' && j1?.decisions?.[0]?.item === 'API-1' && j1?.decisions?.[0]?.answer === 'graphql', 'E1 the decision is the chosen one (graphql)');
  check(j1?.answered === 1 && j1?.total === 1 && j1?.roundId === 'api-style' && j1?.url === url1, 'E1 answered/total/roundId/url are right');
  check(await isClosed(url1), 'E1 the board port is closed after the exit');

  console.log('\nE2 a round that fails the schema');
  const bad = join(dirname(r1), 'bad.round.json');
  writeFileSync(bad, JSON.stringify({ id: 'bad', title: 'No items' }));
  const a2 = ask([bad, '--no-open']);
  const x2 = await a2.exited();
  check(x2.code === 1, `E2 exit 1 (got ${x2.code})`);
  check(a2.out() === '', 'E2 stdout is empty');
  check(a2.err().includes('fix:') && !a2.err().includes('Board:'), 'E2 stderr says what to fix and no board was opened');

  console.log('\nE3 --no-open (every journey here uses it) and a missing file');
  const a3 = ask([join(work, 'nowhere.round.json'), '--no-open']);
  const x3 = await a3.exited();
  check(x3.code === 1 && a3.out() === '' && a3.err().includes('nowhere.round.json'), 'E3 a missing file: exit 1, empty stdout, the file is named');

  console.log('\nE4 SIGINT and SIGTERM');
  // Windows has no signals to catch (kill ends the process outright, with no exit code of 130 or 143): checked on Linux and macOS only.
  for (const [signal, code] of process.platform === 'win32' ? [] : [['SIGINT', 130], ['SIGTERM', 143]]) {
    const r = newRound(`sig-${signal}`);
    const a = ask([r, '--no-open']);
    const url = await boardOf(a);
    a.child.kill(signal);
    const x = await a.exited();
    check(x.code === code, `E4 ${signal} exits ${code} (got ${x.code}, signal ${x.signal})`);
    check(a.out() === '', `E4 ${signal}: stdout is empty`);
    check(await isClosed(url), `E4 ${signal}: the board port is closed`);
    const again = ask([r, '--no-open']);
    const urlAgain = await boardOf(again);
    check(Boolean(urlAgain), `E4 ${signal}: the lock was freed (a new ask on the same round starts a board, not exit 5)`);
    again.child.kill('SIGINT');
    await again.exited();
  }

  console.log('\nE5 two asks on two different rounds at the same time');
  const rA = newRound('alpha');
  const rB = newRound('beta');
  const aA = ask([rA, '--no-open']);
  const aB = ask([rB, '--no-open']);
  const urlA = await boardOf(aA);
  const urlB = await boardOf(aB);
  check(urlA !== urlB && new URL(urlA).port !== new URL(urlB).port, 'E5 the two boards have different ports');
  await choose(urlA, 'GraphQL');
  await choose(urlB, 'REST');
  const [xA, xB] = [await aA.exited(), await aB.exited()];
  check(xA.code === 0 && xB.code === 0, 'E5 both exit 0');
  check(parse(aA.out())?.decisions?.[0]?.answer === 'graphql' && parse(aB.out())?.decisions?.[0]?.answer === 'rest', 'E5 each result is its own round\'s answer (graphql / rest)');

  console.log('\nE6 a round that is already answered: default, --reuse, --fresh');
  const a6 = ask([r1, '--no-open']);
  const x6 = await a6.exited();
  check(x6.code === 4 && a6.out() === '' && !a6.err().includes('Board:'), 'E6 default: exit 4, empty stdout, no board');
  check(a6.err().includes('--reuse') && a6.err().includes('--fresh'), 'E6 default: stderr names --reuse and --fresh');
  const a6r = ask([r1, '--no-open', '--reuse']);
  const x6r = await a6r.exited();
  const j6r = parse(a6r.out());
  check(x6r.code === 0 && j6r?.reused === true && j6r?.decisions?.[0]?.answer === 'graphql' && !a6r.err().includes('Board:'), 'E6 --reuse: the old decision, reused:true, no board');
  const a6f = ask([r1, '--no-open', '--fresh']);
  const url6f = await boardOf(a6f);
  const archived = readdirSync(dirname(r1)).filter((name) => /\.answers\.\d{8}T\d{6}Z(-\d+)?\.json$/.test(name));
  check(archived.length === 1, 'E6 --fresh: the old answers file was kept under a UTC-stamped name');
  check(archived.length === 1 && readFileSync(join(dirname(r1), archived[0]), 'utf8').includes('graphql'), 'E6 --fresh: the kept file still holds the old decision');
  await choose(url6f, 'REST');
  const x6f = await a6f.exited();
  check(x6f.code === 0 && parse(a6f.out())?.decisions?.[0]?.answer === 'rest', 'E6 --fresh: asked again, the new decision is rest');

  console.log('\nE7 --timeout with nobody answering');
  const a7 = ask([newRound('slow'), '--no-open', '--timeout', '2s']);
  const url7 = await boardOf(a7);
  const x7 = await a7.exited();
  const j7 = parse(a7.out());
  check(x7.code === 3, `E7 exit 3 (got ${x7.code})`);
  check(j7?.status === 'timeout' && j7?.answered === 0 && j7?.total === 1 && Array.isArray(j7?.decisions), 'E7 JSON says status timeout with the (empty) decisions so far');
  check(await isClosed(url7), 'E7 the board port is closed');

  console.log('\nE8 two asks on the same round');
  const r8 = newRound('twice');
  const first = ask([r8, '--no-open']);
  const url8 = await boardOf(first);
  const second = ask([r8, '--no-open']);
  const x8 = await second.exited();
  check(x8.code === 5 && second.out() === '' && !second.err().includes('Board:'), 'E8 the second ask exits 5 with empty stdout and no board');
  check(/\.lock/.test(second.err()), 'E8 the refusal names the lock file to delete');
  await choose(url8, 'REST');
  const xFirst = await first.exited();
  check(xFirst.code === 0 && parse(first.out())?.decisions?.[0]?.answer === 'rest', 'E8 the first ask is unaffected and completes');

  console.log('\nE9 a note with new lines, quotes, </script> and Unicode');
  const note = 'line one\nline "two" </script><b>x</b> ñ Việt Nam 😀 \\ back';
  const a9 = ask([newRound('note'), '--no-open']);
  const url9 = await boardOf(a9);
  await choose(url9, 'GraphQL', note);
  const x9 = await a9.exited();
  const j9 = parse(a9.out());
  check(x9.code === 0 && j9 !== undefined, 'E9 exit 0 and stdout is valid JSON');
  check(j9?.decisions?.[0]?.note === note, 'E9 the note comes back byte for byte');

  console.log('\nE10 the other commands still behave');
  const v = spawn(process.execPath, [cli, 'validate', r1], { stdio: ['ignore', 'pipe', 'pipe'] });
  const vCode = await new Promise((done) => v.on('close', done));
  check(vCode === 0, 'E10 validate on a good round exits 0');
  const s = spawn(process.execPath, [cli, 'schema'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let schemaOut = '';
  s.stdout.on('data', (chunk) => (schemaOut += chunk));
  await new Promise((done) => s.on('close', done));
  check(parse(schemaOut)?.type === 'object', 'E10 schema prints a JSON Schema');
  const h = spawn(process.execPath, [cli, 'ask'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let helpErr = '';
  h.stderr.on('data', (chunk) => (helpErr += chunk));
  const hCode = await new Promise((done) => h.on('close', done));
  check(hCode === 2 && helpErr.includes('deciboard ask <round.json>'), 'E10 ask with no round file exits 2 and shows its usage');
  check(!existsSync(join(work, 'nowhere.round.answers.json')), 'E10 a refused ask left no answers file behind');
  await finish();
} catch (error) {
  console.error('Ask smoke crashed:', error);
  check(false, `unhandled: ${error.message}`);
  await finish();
}
