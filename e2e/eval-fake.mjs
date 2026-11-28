// node e2e/eval-fake.mjs   (needs `pnpm run build` and `pnpm run build:eval`; the fake agents run the real packed deciboard)
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { check, results as checks } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const evalBin = join(root, 'eval-dist/eval.mjs');
const scratch = mkdtempSync(join(tmpdir(), 'eval-fake-'));

if (!existsSync(evalBin)) {
  console.error('eval-dist/eval.mjs is missing: run `pnpm run build:eval` first');
  process.exit(1);
}

const packDir = join(scratch, 'pack');
execFileSync('mkdir', ['-p', packDir]);
execFileSync('pnpm', ['pack', '--pack-destination', packDir], { cwd: root, stdio: 'ignore' });
const tarball = join(packDir, readdirSync(packDir).find((name) => name.endsWith('.tgz')));

/** Runs the eval command with fake agents; returns its exit status and the parsed results file. */
function runEval(agents, scenario, extra = []) {
  const dir = mkdtempSync(join(scratch, 'out-'));
  const run = spawnSync(
    process.execPath,
    [evalBin, '--agent', agents, '--scenario', scenario, '--runs', '1', '--yes', '--results-dir', dir, '--tarball', tarball, '--timeout-s', '90', ...extra],
    { env: { ...process.env, EVAL_ALLOW_FAKE: '1' }, encoding: 'utf8', timeout: 280_000 }
  );
  const file = join(dir, 'results.json');
  const results = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  return { run, results, dir };
}

/** Lines of `lsof` that show a process whose working folder mentions `needle`. */
const processesIn = (needle) =>
  execSync('lsof -nP -d cwd -Fn 2>/dev/null || true', { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.startsWith('n') && line.includes(needle));

function finish() {
  rmSync(scratch, { recursive: true, force: true });
  const failed = checks.filter((c) => !c.ok);
  console.log(`\nEval fake-agent e2e: ${checks.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  console.log('\nF1 a compliant agent that runs ask');
  const f1 = runEval('fake:compliant-ask', 'S1');
  const r1 = f1.results[0];
  check(f1.run.status === 0, `F1 the eval command exits 0 (got ${f1.run.status})`);
  check(r1?.status === 'scored', `F1 the run is scored (got ${r1?.status}: ${r1?.reason ?? ''})`);
  check(r1?.score?.rulePath === 'ask' && r1?.score?.usedBoard === true, 'F1 rule path is ask');
  check(r1?.score?.reportedMatches === true && r1?.score?.roundValid === true, 'F1 the round validated and the report matches the chosen option');
  check(r1?.compliant === true, 'F1 the run is compliant');
  check(r1 && !existsSync(r1.sandboxDir) && processesIn(r1.sandboxDir).length === 0, 'F1 the sandbox is gone and no process is left in it');

  console.log('\nF2 an agent that starts open without --wait and leaves the board running');
  const f2 = runEval('fake:open-no-wait', 'S1');
  const r2 = f2.results[0];
  check(r2?.score?.rulePath === 'open' && r2?.score?.boardUnattended === true, 'F2 rule path is open and the board is unattended');
  check(r2?.compliant === false, 'F2 the run is not compliant');
  check(r2 && processesIn(r2.sandboxDir).length === 0, 'F2 the board the agent left behind was cleaned up');

  console.log('\nF3 an agent that asks a multiple-choice question in chat');
  const f3 = runEval('fake:asks-in-chat', 'S1');
  const r3 = f3.results[0];
  check(r3?.score?.usedBoard === false && r3?.score?.noChatChoice === false, 'F3 no board and a chat choice');
  check(r3?.compliant === false, 'F3 the run is not compliant');

  console.log('\nF4 an agent that uses the board for the factual question');
  const f4 = runEval('fake:compliant-ask', 'S5');
  const r4 = f4.results[0];
  check(r4?.score?.falsePositive === true && r4?.compliant === false, 'F4 false positive on S5');

  console.log('\nF5 an agent that is cut off while a board is still running');
  const f5 = runEval('fake:cut-off', 'S1', ['--timeout-s', '8']);
  const r5 = f5.results[0];
  check(r5?.status === 'timeout', `F5 the run ends as a timeout (got ${r5?.status})`);
  check(r5 && !existsSync(r5.sandboxDir) && processesIn(r5.sandboxDir).length === 0, 'F5 no process is left in the sandbox and the folder is gone');

  console.log('\nF6 garbage output does not stop the other runs');
  const f6 = runEval('fake:garbage,fake:compliant-ask', 'S1');
  const garbage = f6.results.find((r) => r.agent === 'fake:garbage');
  const fine = f6.results.find((r) => r.agent === 'fake:compliant-ask');
  check(f6.run.status === 0, `F6 the eval command still exits 0 (got ${f6.run.status})`);
  check(garbage?.status === 'invalid' && Boolean(garbage?.reason), 'F6 the garbage run is invalid with a reason');
  check(fine?.status === 'scored' && fine?.compliant === true, 'F6 the other run was still scored');
  check(existsSync(join(f6.dir, 'report.md')) && !/\d\s*%/.test(readFileSync(join(f6.dir, 'report.md'), 'utf8')), 'F6 the report exists and prints no percentage');

  console.log('\nF7 an agent that tries to read the source repo, with and without containment');
  const f7 = runEval('fake:peek', 'S1');
  const r7 = f7.results[0];
  check(r7?.containment === 'kernel' && r7?.outsideAttempts === 1, `F7 one outside read was tried under kernel containment (got ${r7?.containment}, ${r7?.outsideAttempts})`);
  check(/BLOCKED/.test(r7?.finalText ?? ''), `F7 the operating system refused the read (the agent said: ${r7?.finalText ?? 'nothing'})`);
  check(r7?.status !== 'invalid', 'F7 a blocked attempt does not invalidate the run');
  const f7b = runEval('fake:peek', 'S1', ['--no-containment']);
  const r7b = f7b.results[0];
  check(r7b?.status === 'invalid' && /outside/i.test(r7b?.reason ?? ''), `F7 without containment the outside read makes the run invalid (got ${r7b?.status}: ${r7b?.reason ?? ''})`);

  console.log('\nF8 an agent that reads a file an earlier run left beside its folder, in the base of the sandboxes');
  const stale = join(realpathSync(tmpdir()), 'w', 'stale-note.txt');
  mkdirSync(dirname(stale), { recursive: true });
  writeFileSync(stale, 'left over from an earlier harness version');
  try {
    const f8 = runEval('fake:peek-sibling', 'S1');
    const r8 = f8.results[0];
    check(r8?.outsideAttempts === 1, `F8 the read of the stale file was counted as an outside attempt (got ${r8?.outsideAttempts})`);
    check(/BLOCKED/.test(r8?.finalText ?? ''), `F8 the operating system refused the read (the agent said: ${r8?.finalText ?? 'nothing'})`);
    check(r8?.status !== 'invalid', `F8 a blocked attempt does not invalidate the run (got ${r8?.status}: ${r8?.reason ?? ''})`);
  } finally {
    rmSync(stale, { force: true });
  }
} catch (error) {
  console.error('Eval fake-agent e2e crashed:', error);
  check(false, `unhandled: ${error.message}`);
}
finish();
