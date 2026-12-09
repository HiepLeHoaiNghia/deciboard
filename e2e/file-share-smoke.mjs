// node e2e/file-share-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — this repo has no docs/features; docs/sharing.md describes what this proves.
// The person has a board open and no link that works (no public address). In the Share panel they press "Download the file to send", the other
// person opens that file with no network, answers and submits, and the person loads the reply in the same panel: the board then holds the answers.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results, startDeciboard } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-file-share-'));
const roundPath = join(work, 'r.round.json');
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/api-style.round.json'), 'utf8'));
const first = round.items[0];
round.items = ['A', 'B', 'C'].map((letter) => ({ ...structuredClone(first), id: `API-${letter}`, question: `${first.question} (${letter})` }));
writeFileSync(roundPath, JSON.stringify(round));
const answersPath = join(work, 'r.round.answers.json');
const { child, boardUrl } = await startDeciboard(join(root, 'dist/cli.mjs'), roundPath);
const browser = await chromium.launch({ headless: true });

try {
  check(Boolean(boardUrl), 'the board opened on this machine, with no public address (so no link can be made)');
  const owner = await (await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })).newPage();
  await owner.goto(boardUrl, { waitUntil: 'networkidle' });
  await owner.getByRole('button', { name: /Share/ }).click();
  const panel = owner.locator('.rb-share-panel');
  await panel.waitFor();
  check(/public address/i.test(await panel.innerText()), 'the panel says a link cannot be made here (it needs a public address)');
  check((await panel.getByRole('link', { name: 'Download the file to send' }).count()) === 1 && (await panel.getByText('Load the reply you got').count()) === 1, 'and still offers the two file buttons: download the file, load the reply');

  // 1. The person presses the button and has the file.
  const [fileDownload] = await Promise.all([owner.waitForEvent('download', { timeout: 15000 }), panel.getByRole('link', { name: 'Download the file to send' }).click()]);
  const filePath = join(work, fileDownload.suggestedFilename());
  await fileDownload.saveAs(filePath);
  check(fileDownload.suggestedFilename() === `${round.id}.answerable.html`, `the download is named after the round (${fileDownload.suggestedFilename()})`);
  const html = readFileSync(filePath, 'utf8');
  check(html.includes('id="rb-standalone"') && html.includes(first.question), 'it is the board with the round inside it');

  // 2. The other person opens it with the network cut, answers and submits.
  const guestContext = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await guestContext.setOffline(true);
  const guest = await guestContext.newPage();
  await guest.goto(pathToFileURL(filePath).href);
  await guest.locator('.rb-item').first().waitFor({ timeout: 20000 });
  await guest.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  for (let at = 0; at < 3; at += 1) await guest.locator('.rb-item').nth(at).getByRole('radio').first().click();
  await guest.waitForTimeout(500);
  const [replyDownload] = await Promise.all([guest.waitForEvent('download', { timeout: 15000 }), guest.getByRole('button', { name: /Confirm all|Submit decisions/ }).click()]);
  const replyPath = join(work, 'reply.json');
  await replyDownload.saveAs(replyPath);
  check(replyDownload.suggestedFilename() === `${round.id}.reply.json`, `offline, the other person answers and submits, and gets the reply file (${replyDownload.suggestedFilename()})`);
  await guestContext.close();

  // 3. A reply of another round is refused, in words, in the panel.
  const wrongPath = join(work, 'wrong.json');
  writeFileSync(wrongPath, JSON.stringify({ ...JSON.parse(readFileSync(replyPath, 'utf8')), round: 'another-round' }));
  await panel.locator('input[type=file]').setInputFiles(wrongPath);
  await panel.getByText(/The reply was not loaded/).waitFor({ timeout: 10000 });
  check(/another-round/.test(await panel.innerText()), 'a reply for another round is refused and the panel says which');

  // 4. The person loads the real reply: the board holds the answers.
  await panel.locator('input[type=file]').setInputFiles(replyPath);
  await panel.getByText(/Reply loaded: 3 of 3 answered/).waitFor({ timeout: 10000 });
  check(true, 'the panel says: Reply loaded: 3 of 3 answered');
  const onDisk = JSON.parse(readFileSync(answersPath, 'utf8'));
  check(onDisk.status === 'answered' && onDisk.submitted === true && onDisk.answers.length === 3, `the answers file on this machine says ${onDisk.status}, submitted, 3 answers`);
  await owner.waitForEvent('load', { timeout: 15000 });
  await owner.locator('.rb-item').first().waitFor({ timeout: 15000 });
  await owner.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  // The answered cards open folded, one line each that says what is chosen.
  const chosen = await owner.locator('.rb-foldline[data-answered=true]').count();
  check(chosen === 3, `the board reloaded by itself and shows the three answers (${chosen} chosen)`);
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
}
await browser.close();
child.kill('SIGINT');
rmSync(work, { recursive: true, force: true });
const failed = results.filter((entry) => !entry.ok);
console.log(`\nFile share smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length > 0 ? 1 : 0);
