// node e2e/history-smoke.mjs   (needs `pnpm run build`)
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { check, results, startDeciboard } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist/cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'deciboard-history-e2e-'));
const home = join(work, 'home');
process.env.DECIBOARD_HOME = home;
// The round lives in a temporary folder, which is the case the history is for.
const roundFile = join(work, 'tmp-round', 'api.round.json');
execFileSync('mkdir', ['-p', join(work, 'tmp-round')]);
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
round.meta = { project: 'acme' };
writeFileSync(roundFile, JSON.stringify(round));

const { child, boardUrl } = await startDeciboard(cli, roundFile);
const history = (...args) => spawnSync(process.execPath, [cli, 'history', ...args], { env: { ...process.env, DECIBOARD_HOME: home }, encoding: 'utf8', input: '' });
const post = (answers, submit = true) =>
  fetch(`${boardUrl}answers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...(submit ? { submit: true } : {}), answers: Object.fromEntries(Object.entries(answers).map(([id, value]) => [id, { answer: value, note: id === round.items[0].id ? 'because of the pager' : '', timestamp: '2026-11-10T09:00:00.000Z' }])) })
  });

async function finish() {
  child.kill('SIGINT');
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nHistory smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  const first = Object.fromEntries(round.items.map((entry) => [entry.id, entry.options[0].value]));
  const partial = Object.fromEntries(Object.entries(first).slice(0, 2));
  check((await post(partial)).status === 200, 'a partial save is accepted');
  check(!existsSync(join(home, 'history')), 'nothing is written to the history before the round is answered');

  check((await post(first, false)).status === 200, 'every item chosen but not submitted is accepted as a draft');
  check(!existsSync(join(home, 'history')), 'a draft with every item chosen is not in the history until Submit');
  check((await post(first)).status === 200, 'the save that submits every item is accepted');
  const projectDir = join(home, 'history', 'acme');
  const records = existsSync(projectDir) ? readdirSync(projectDir) : [];
  check(records.length === 1 && /^\d{4}-\d{2}-\d{2}-/.test(records[0]), `one record is in the history of the project (${records.join(', ')})`);
  const files = records[0] ? readdirSync(join(projectDir, records[0])).sort() : [];
  check(files.join() === 'answers.json,meta.json,round.json', `the record has the three files (${files.join(', ')})`);

  await post(first);
  check(readdirSync(projectDir).length === 1 && !existsSync(join(projectDir, records[0], 'r2')), 'saving the same answers again adds nothing');

  const listed = history();
  check(listed.status === 0 && listed.stdout.includes(`acme/${records[0]}`) && listed.stdout.includes(round.title), `history lists it (${listed.stdout.trim().split('\n')[0]})`);
  const found = history('--search', 'PAGER');
  check(found.stdout.includes(records[0]), 'history --search finds the phrase of a note, whatever its case');
  check(history('--search', 'no such phrase anywhere').stdout.includes('No decisions found'), 'a phrase that is nowhere finds nothing');
  const shown = history('show', `acme/${records[0]}`);
  check(shown.status === 0 && shown.stdout.includes(round.items[0].question) && shown.stdout.includes('because of the pager'), 'history show prints the question and the note');

  const changed = { ...first, [round.items[0].id]: round.items[0].options[1].value };
  await post(changed);
  check(existsSync(join(projectDir, records[0], 'r2', 'answers.json')), 'a changed answer makes revision 2');
  check(history('show', `acme/${records[0]}`, '--revision', '1').stdout.includes('Revision 1 of 2'), 'revision 1 is still there');
  check(history().stdout.includes('2 revisions'), 'the list counts the revisions');

  // J2: purge. Without a terminal and without --yes it refuses and deletes nothing; with --yes it deletes only the old record.
  const oldDir = join(projectDir, '2020-01-01-ancient');
  cpSync(join(projectDir, records[0]), oldDir, { recursive: true });
  rmSync(join(oldDir, 'r2'), { recursive: true, force: true });
  const meta = JSON.parse(readFileSync(join(oldDir, 'meta.json'), 'utf8'));
  writeFileSync(join(oldDir, 'meta.json'), JSON.stringify({ ...meta, id: 'acme/2020-01-01-ancient', date: '2020-01-01', answeredAt: '2020-01-01T09:00:00.000Z', title: 'An ancient round' }));
  check(history().stdout.includes('An ancient round'), 'the copied old record is listed');
  const refused = history('purge', '--older-than', '90d');
  check(refused.status === 2 && refused.stderr.includes('--yes') && existsSync(oldDir), `purge without --yes and without a terminal refuses and deletes nothing (exit ${refused.status})`);
  const deleted = history('purge', '--older-than', '90d', '--yes');
  check(deleted.status === 0 && deleted.stdout.includes('2020-01-01-ancient') && !existsSync(oldDir), 'purge --yes deletes the old record');
  check(existsSync(join(projectDir, records[0], 'round.json')), 'and leaves the record of today alone');
  check(history('purge', '--older-than', '1d', '--yes').stdout.includes('Nothing older than 1 days'), 'a record from today is not old enough for 1d');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
