// node e2e/hub-smoke.mjs   (needs `pnpm run build`; DECIBOARD_HOME is a throwaway folder, so the user's real registry is never touched)
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { check, results, until } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cli = resolve(here, '../dist/cli.mjs');
const fixture = join(here, 'fixtures/api-style.round.json');
const work = mkdtempSync(join(tmpdir(), 'deciboard-hub-'));
const home = join(work, 'home');
const env = { ...process.env, DECIBOARD_HOME: home };
const running = new Set();

/** A round in a project folder (`.git` makes the folder the project) with its own answers file. */
function round(project, name) {
  const dir = join(work, project);
  mkdirSync(join(dir, '.git'), { recursive: true });
  const path = join(dir, `${name}.round.json`);
  copyFileSync(fixture, path);
  return path;
}

function start(args) {
  const child = spawn(process.execPath, [cli, ...args], { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  child.stderr.on('data', (chunk) => (err += chunk));
  const exited = new Promise((done) => child.on('close', (code, signal) => done({ code, signal })));
  running.add(child);
  void exited.then(() => running.delete(child));
  return { child, out: () => out, err: () => err, exited };
}

/** Runs a command to its end and returns its code and both outputs. */
function runOnce(args) {
  const proc = start(args);
  return proc.exited.then(({ code }) => ({ code, out: proc.out(), err: proc.err() }));
}

const boards = async (hubUrl) => (await (await fetch(`${hubUrl}api/boards`)).json()).boards;
const rowOf = async (hubUrl, title) => (await boards(hubUrl)).find((board) => board.title === title);

async function answer(boardUrl) {
  const origin = new URL(boardUrl).origin;
  return fetch(`${boardUrl}answers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ submit: true, answers: { 'API-1': { answer: 'rest', note: '', timestamp: new Date().toISOString() } } })
  });
}

try {
  console.log('\nJ4 the hub first, then the boards: a board prints where the hub is');
  const hub = start(['hub', '--port', '0']);
  const hubUrl = await until(() => hub.out().match(/^Hub: (\S+)/m)?.[1], 'the hub address on stdout', 10000);
  if (!hubUrl) throw new Error('the hub did not start');

  const a = start(['ask', round('alpha', 'one'), '--no-open']);
  const b = start(['open', round('alpha', 'two'), '--port', '0']);
  const c = start(['ask', round('beta', 'one'), '--no-open']);
  const aUrl = await until(() => a.err().match(/^Board: (\S+)/m)?.[1], 'board A on stderr', 10000);
  const bUrl = await until(() => b.out().match(/^\s+Board:\s+(\S+)/m)?.[1], 'board B on stdout', 10000);
  await until(() => c.err().match(/^Board: (\S+)/m)?.[1], 'board C on stderr', 10000);
  const lines = a.err().split('\n');
  check(/^Board: /.test(lines[0]), 'J4 the first line of ask stderr is still the Board address');
  check(lines.some((line) => line === `Hub: ${hubUrl}`), 'J4 ask prints the Hub address on stderr');
  check(a.out() === '', 'J4 ask has printed nothing on stdout while it waits (stdout stays one JSON document)');
  check(b.out().includes(`Hub:     ${hubUrl}`), 'J4 open prints the Hub address too');

  console.log('\nJ1 three boards from two projects: three rows under two headings, and answering one changes its row within 2 seconds');
  const listed = await until(async () => ((await boards(hubUrl)).length === 3 ? await boards(hubUrl) : null), 'three rows', 10000);
  check(listed?.length === 3 && listed.every((row) => row.status === 'waiting'), 'J1 three boards are listed, all waiting');
  check(new Set((listed ?? []).map((row) => row.project)).size === 2, 'J1 they belong to two projects');
  const page = await (await fetch(hubUrl)).text();
  check((page.match(/<h2[ >]/g) ?? []).length === 2, 'J1 the page shows two project headings');
  check(page.includes('3 waiting for you'), 'J1 the header says 3 waiting for you');
  check(listed?.every((row) => page.includes(`href="${row.url}"`)), 'J1 each row links to its own board address');
  const titles = (listed ?? []).map((row) => row.title);

  const before = Date.now();
  check((await answer(bUrl)).status === 200, 'J1 the open board takes the answer');
  const answered = await until(async () => {
    const found = (await boards(hubUrl)).find((row) => row.url === bUrl);
    return found?.status === 'answered' ? found : null;
  }, 'the row to turn answered', 4000);
  check(answered !== null && Date.now() - before < 2500, `J1 the row turned answered within 2 seconds (${Date.now() - before} ms)`);
  check((await (await fetch(hubUrl)).text()).includes('2 waiting for you'), 'J1 the header now says 2 waiting for you');

  console.log('\nJ2 killing a board marks its row stopped');
  c.child.kill('SIGKILL');
  const cUrl = c.err().match(/^Board: (\S+)/m)?.[1];
  const stopped = await until(async () => {
    const found = (await boards(hubUrl)).find((row) => row.url === cUrl);
    return found?.status === 'stopped' ? found : null;
  }, 'the killed board to show stopped', 4000);
  check(stopped !== null, 'J2 the killed board shows as stopped');
  check((await (await fetch(hubUrl)).text()).includes('class="board stopped"'), 'J2 the page greys it (stopped class)');

  console.log('\nJ3 stop: an unknown id is refused, stale boards are stopped, the dead one is cleared, a fresh one is left alone');
  const unknown = await runOnce(['stop', 'b-doesnotexist']);
  check(unknown.code === 1 && /not in the registry/i.test(unknown.err), 'J3 stop of an unknown id exits 1 and says it is not in the registry');
  const aRow = (await boards(hubUrl)).find((row) => row.url === aUrl);
  await sleep(1300);
  const ps = await runOnce(['ps']);
  check(ps.code === 0 && ps.out.includes(aRow.id) && /stale/.test(ps.out) === false, 'J3 ps lists the boards and nothing is stale yet at the default threshold');
  const stale = await runOnce(['stop', '--stale', '--older-than', '1s']);
  check(stale.code === 0, `J3 stop --stale exits 0 (got ${stale.code}: ${stale.err})`);
  check(new RegExp(`Stopped: .*${aRow.id}`).test(stale.out), 'J3 it stopped the waiting board that is older than the threshold');
  check(/Removed \(already gone\): .*b-/.test(stale.out), 'J3 it cleared the registry file of the killed board');
  const aEnd = await Promise.race([a.exited, sleep(6000).then(() => null)]);
  // Windows has no SIGTERM to catch: `stop` ends the process outright, so it exits with no code of 143 and leaves its row and address file behind.
  check(aEnd !== null && (process.platform === 'win32' || aEnd.code === 143), `J3 the stopped ask exited with 143 (got ${aEnd?.code})`);
  const bStill = await fetch(`${bUrl}identity`).then((reply) => reply.json(), () => null);
  check(bStill?.id !== undefined, 'J3 the board that was answered a moment ago (not stale at the default idle limit) is still running');
  const left = await boards(hubUrl);
  check(process.platform === 'win32' || !left.some((row) => titles.length && row.status === 'stopped'), 'J3 no stopped row is left in the registry');
  check(existsSync(join(home, 'boards')), 'J3 the registry lives in DECIBOARD_HOME');

  hub.child.kill('SIGINT');
  const hubEnd = await Promise.race([hub.exited, sleep(5000).then(() => null)]);
  check(hubEnd !== null, 'J4 Ctrl+C ends the hub');
  check(process.platform === 'win32' || !existsSync(join(home, 'hub.json')), 'J4 and it removes its address file');
} catch (error) {
  console.error('Hub e2e crashed:', error);
  check(false, `unhandled: ${error.message}`);
} finally {
  for (const child of running) child.kill('SIGKILL');
  // Windows keeps a folder locked for a moment after its processes end: try again, and let go of a folder that stays locked (the system clears the temp folder).
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    // not worth a failing run
  }
}

const failed = results.filter((result) => !result.ok).length;
console.log(`\nHub e2e: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
