// living-docs-exempt — this repo has no docs/features; the e2e suite is described in CONTRIBUTING.md and run by CI.
// Runs every e2e smoke, one after the other, each in its own process with a time limit; a failing smoke does not stop the others.
// Usage: node e2e/run-smokes.mjs [name-fragment ...]   (no argument: all of them). Exit code 1 when any smoke fails.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const only = process.argv.slice(2);
const files = readdirSync(here)
  .filter((name) => name.endsWith('-smoke.mjs') || name === 'run-all-e2e.mjs')
  .filter((name) => only.length === 0 || only.some((part) => name.includes(part)))
  .sort();

const LIMIT_MS = 180_000;
const results = [];

for (const name of files) {
  const started = Date.now();
  const verdict = await new Promise((done) => {
    const child = spawn(process.execPath, [join(here, name)], { env: { ...process.env, DECIBOARD_HEADLESS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const timer = setTimeout(() => {
      child.kill();
      done({ ok: false, why: `no end after ${LIMIT_MS / 1000}s`, output });
    }, LIMIT_MS);
    child.on('exit', (code) => {
      clearTimeout(timer);
      done({ ok: code === 0, why: `exit code ${code}`, output });
    });
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`${verdict.ok ? 'PASS' : 'FAIL'}  ${name}  (${seconds}s)`);
  // The output of a failing smoke goes to the log, in a group a CI page folds.
  if (!verdict.ok) console.log(`::group::${name}: ${verdict.why}\n${verdict.output}\n::endgroup::`);
  results.push({ name, ...verdict });
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length} of ${results.length} smokes passed${failed.length ? `; failed: ${failed.map((result) => result.name).join(', ')}` : ''}`);
process.exit(failed.length ? 1 : 0);
