// node e2e/starter-smoke.mjs   (needs `pnpm run build`)
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { check, results, until } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cli = resolve(here, '../dist/cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'deciboard-starters-'));
const node = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd: work });

try {
  for (const kind of ['architecture', 'database', 'ui']) {
    const printed = node('example', kind);
    check(printed.status === 0 && printed.stderr === '', `example ${kind} prints a round and nothing on stderr`);
    const file = join(work, `${kind}.round.json`);
    writeFileSync(file, printed.stdout);
    const strict = node('validate', file, '--strict');
    check(strict.status === 0 && !/warning/i.test(strict.stdout + strict.stderr), `${kind}: validate --strict exits 0 with no warning (${strict.stdout.trim().split('\n')[0]})`);

    // The person answers every item over HTTP, as the board would send it.
    const child = spawn(process.execPath, [cli, 'ask', file, '--no-open', '--timeout', '30s'], { cwd: work, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (err += chunk));
    const exited = new Promise((done) => child.on('close', (code) => done(code)));
    const url = await until(() => err.match(/^Board: (\S+)/m)?.[1], `${kind}: the board address on stderr`, 10000);
    const round = JSON.parse(printed.stdout);
    const answers = Object.fromEntries(round.items.map((entry) => [entry.id, { answer: entry.options[0].value, note: '', timestamp: new Date().toISOString() }]));
    const saved = await fetch(`${url}answers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ submit: true, answers }) });
    check(saved.status === 200, `${kind}: the board accepts the answers`);
    const code = await Promise.race([exited, new Promise((resolveTimeout) => setTimeout(() => resolveTimeout('timeout'), 20000))]);
    const result = JSON.parse(out || '{}');
    check(code === 0 && result.status === 'answered' && result.answered === round.items.length && result.total === round.items.length, `${kind}: ask exits 0 with status answered (${code}, ${result.status}, ${result.answered}/${result.total})`);
    child.kill('SIGKILL');
  }

  check(node('example', 'nonsense').status === 2, 'example with a kind that does not exist exits 2');
  check(node('example').stdout === node('example', 'architecture').stdout, 'example with no kind prints the architecture starter');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
rmSync(work, { recursive: true, force: true });
const failed = results.filter((r) => !r.ok);
console.log(`\nStarter smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length > 0 ? 1 : 0);
