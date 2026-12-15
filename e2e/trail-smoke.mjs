// node e2e/trail-smoke.mjs   (needs `pnpm run build`)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard, startTestTarget, until } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist/cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'deciboard-trail-e2e-'));
const roundFile = join(work, 'dogfood.round.json');
const answersFile = join(work, 'dogfood.round.answers.json');
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/sample.round.json'), 'utf8'));
round.items = round.items.slice(0, 4);
writeFileSync(roundFile, JSON.stringify(round));
const [first, second] = round.items;
const target = await startTestTarget();
const browser = await chromium.launch({ headless: true });
const onDisk = () => JSON.parse(readFileSync(answersFile, 'utf8'));
const post = (url, picks, submit = true) =>
  fetch(`${url}answers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...(submit ? { submit: true } : {}), answers: Object.fromEntries(Object.entries(picks).map(([id, value]) => [id, { answer: value, note: '', timestamp: new Date().toISOString() }])) })
  });
const card = (page, id) => page.locator(`[data-item="${id}"]`);
const openAll = (page) => page.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d) => (d.open = true)));

async function finish() {
  await browser.close();
  target.server.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nTrail smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  // J1: answer an item with one option, then with another: the card shows the change.
  const one = await startDeciboard(cli, roundFile, target.url);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(one.boardUrl, { waitUntil: 'networkidle' });
  await openAll(page);
  const labelA = first.options[0].label;
  const labelB = first.options[1].label;
  await card(page, first.id).getByRole('radio', { name: labelA }).check();
  await page.waitForFunction(() => document.querySelector('.rb-saved')?.textContent?.startsWith('Saved'));
  check((await card(page, first.id).locator('.rb-trail').count()) === 0, 'the first answer is not a change: no trail yet');
  await card(page, first.id).getByRole('radio', { name: labelB }).check();
  const line = card(page, first.id).locator('.rb-trail-latest');
  await line.waitFor();
  // The line in sight cuts a long option; its title has the whole of it.
  const text = (await line.getAttribute('title')) ?? '';
  check(text.startsWith(`Changed from "${labelA}" to "${labelB}" at `) && text.endsWith(' UTC'), `the card shows the change: ${text}`);
  check((await card(page, second.id).locator('.rb-trail').count()) === 0, 'and only on the card of that item');
  check(onDisk().history?.length === 1 && onDisk().history[0].from === first.options[0].value && onDisk().history[0].to === first.options[1].value, 'the answers file keeps the same entry in history[]');
  await card(page, first.id).getByRole('radio', { name: labelA }).check();
  await page.waitForFunction((id) => document.querySelectorAll(`[data-item="${id}"] .rb-trail-more li`).length === 1, first.id);
  const folded = await card(page, first.id).locator('.rb-trail-more').evaluate((el) => ({ open: el.open, summary: el.querySelector('summary')?.textContent }));
  check(!folded.open && folded.summary === '1 earlier change', `a second change folds the first under "${folded.summary}", closed`);
  one.child.kill('SIGINT');

  // J2: the round is answered completely, then presented again with one item changed.
  const picks = Object.fromEntries(round.items.map((entry) => [entry.id, entry.options[0].value]));
  const again = await startDeciboard(cli, roundFile, target.url);
  await post(again.boardUrl, picks);
  check(onDisk().status === 'answered' && onDisk().lifecycle === 'answered', 'every item answered: status and lifecycle are answered');
  again.child.kill('SIGINT');
  const changed = JSON.parse(JSON.stringify(round));
  changed.items[1].question = `${changed.items[1].question} (sharper)`;
  writeFileSync(roundFile, JSON.stringify(changed));
  const third = await startDeciboard(cli, roundFile, target.url);
  const after = onDisk();
  check(after.status === 'in-progress' && after.lifecycle === 'reopened', `presented again with one changed item: ${after.status}, ${after.lifecycle}`);
  check(JSON.stringify(after.changed) === JSON.stringify([{ item: second.id, parts: ['question'] }]), `only that item is marked, with the part that changed (${JSON.stringify(after.changed)})`);
  check(after.answers.length === round.items.length, 'every answer is kept');
  const page2 = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page2.goto(third.boardUrl, { waitUntil: 'networkidle' });
  await openAll(page2);
  check((await page2.locator('.rb-changed').count()) === 1 && (await card(page2, second.id).locator('.rb-changed').count()) === 1, 'the board marks that card and no other');
  check(((await card(page2, second.id).locator('.rb-changed').textContent()) ?? '').includes('Changed since you answered: question'), 'the mark says what changed');
  check((await page2.locator(`.rb-ri[data-id="${second.id}"]`).getAttribute('data-status')) === 'changed', 'the item rail marks that item as changed (≠), not as answered'); // living-docs-exempt — e2e script, issue #15
  await card(page2, second.id).getByRole('button', { name: 'Keep my answer' }).click();
  await page2.waitForFunction(() => document.querySelectorAll('.rb-changed').length === 0);
  check((await page2.locator(`.rb-ri[data-id="${second.id}"]`).getAttribute('data-status')) === 'answered', 'after Keep my answer the rail marks it answered again');
  // The screen drops the mark at once; the save that tells the file may still be on its way (a slow machine showed this), so the file is waited for.
  await until(() => onDisk().changed === undefined, 'the answers file to lose the changed mark');
  const kept = onDisk();
  check(kept.status === 'in-progress' && kept.lifecycle === 'reopened' && kept.changed === undefined, `Keep my answer: the mark goes and the round waits for Submit (${kept.status}, ${kept.lifecycle})`);
  await page2.getByRole('button', { name: /Confirm all|Submit decisions/ }).click(); // living-docs-exempt — e2e script
  await page2.waitForFunction(() => document.querySelector('.rb-submit-note') !== null);
  const submitted = onDisk();
  check(submitted.status === 'answered' && submitted.lifecycle === 'answered', `Submit: the round is answered again (${submitted.status}, ${submitted.lifecycle})`);
  third.child.kill('SIGINT');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
