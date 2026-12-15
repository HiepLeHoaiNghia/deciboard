// node e2e/standalone-smoke.mjs   (needs `pnpm run build`; BROWSERS=chromium,firefox,webkit picks the engines, those that are installed run; WEBKIT_PATH=… runs a build of your own)
// living-docs-exempt — this repo has no docs/features; docs/sharing.md describes what this proves.
// `deciboard share --answerable` makes one file. Opened from a disk in a real browser with the network cut, it shows the board, takes the answers,
// keeps them across a reload and offers a reply on Submit; `deciboard receive` turns that reply into the answers file, and `ask --reuse` reads it.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium, firefox, webkit } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist/cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'deciboard-standalone-'));
const roundPath = join(work, 'r.round.json');
// Three items from one: the same item with other ids, so a whole round is answered and the answers are told apart.
const round = JSON.parse(readFileSync(join(root, 'e2e/fixtures/api-style.round.json'), 'utf8'));
const first = round.items[0];
round.items = ['A', 'B', 'C'].map((letter) => ({ ...structuredClone(first), id: `API-${letter}`, question: `${first.question} (${letter})` }));
writeFileSync(roundPath, JSON.stringify(round));
const htmlPath = join(work, 'r.answerable.html');
const answersPath = join(work, 'r.round.answers.json');
const deciboard = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, DECIBOARD_HEADLESS: '1', DECIBOARD_HOME: join(work, 'home') } });

const made = deciboard('share', roundPath, '--answerable', '-o', htmlPath);
check(made.status === 0 && existsSync(htmlPath), `share --answerable wrote the file (exit ${made.status})`);
const html = readFileSync(htmlPath, 'utf8');
check(!/\bsrc="http|\bhref="http|<link /.test(html), 'the file loads nothing from outside: no src or href to a server, no linked stylesheet');

const engines = { chromium, firefox, webkit };
const wanted = (process.env.BROWSERS ?? 'chromium,firefox,webkit').split(',');

async function prove(name) {
  const say = (ok, what) => check(ok, `[${name}] ${what}`);
  let browser;
  try {
    const path = process.env[`${name.toUpperCase()}_PATH`];
    browser = await engines[name].launch({ headless: true, ...(path ? { executablePath: path } : {}) });
  } catch {
    console.log(`  SKIP  [${name}] is not installed here`);
    return;
  }
  rmSync(answersPath, { force: true });
  const seen = [];
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await context.setOffline(true);
  const page = await context.newPage();
  page.on('request', (request) => seen.push(request.url()));
  try {
    await page.goto(pathToFileURL(htmlPath).href);
    await page.locator('.rb-item').first().waitFor({ timeout: 20000 });
    say((await page.locator('.rb-item').count()) === 3, 'offline, from a file: the board shows the three items');
    say(seen.every((url) => url.startsWith('file:')), `every request stayed on the file (${[...new Set(seen.map((url) => url.split(':')[0]))].join(', ')})`);
    say(await page.locator('.rbsa-bar').isVisible(), 'the bar that says what to do and offers the download is there');
    const look = await page.evaluate(() => {
      const bar = document.querySelector('.rbsa-bar');
      return { bar: getComputedStyle(bar).backgroundColor, button: getComputedStyle(bar.querySelector('button')).backgroundColor };
    });
    say(look.bar !== 'rgba(0, 0, 0, 0)' && look.button !== 'rgba(0, 0, 0, 0)', `the bar has a background and the download button a colour of its own (${look.bar}, ${look.button})`); // the theme variables must reach the bar. living-docs-exempt — issue #20
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });

    // A phone-sized window (390 x 664, what iPhone Safari leaves visible): the board ends above the bar, so the last control is not behind it. living-docs-exempt — issue #20
    await page.setViewportSize({ width: 390, height: 664 });
    await page.waitForTimeout(400);
    const fit = await page.evaluate(() => ({
      appBottom: document.getElementById('rb-app')?.getBoundingClientRect().bottom ?? 0,
      barTop: document.querySelector('.rbsa-bar')?.getBoundingClientRect().top ?? 0,
      dvh: CSS.supports('height', '100dvh')
    }));
    say(fit.appBottom <= fit.barTop + 1, `390x664: the board ends above the bar (${Math.round(fit.appBottom)} <= ${Math.round(fit.barTop)}; dvh known: ${fit.dvh})`);
    const menu = await page.locator('.rb-fab').boundingBox(); // the menu must not be behind the bar. living-docs-exempt — issue #20
    say(menu !== null && menu.y + menu.height <= fit.barTop + 1, `390x664: the floating menu is above the bar (its bottom ${Math.round((menu?.y ?? 0) + (menu?.height ?? 0))} <= ${Math.round(fit.barTop)})`);
    await page.setViewportSize({ width: 1400, height: 900 });

    // Nothing answered: the button says so and nothing is downloaded.
    let early = false;
    page.once('download', () => (early = true));
    await page.locator('.rbsa-bar button').click();
    await page.waitForTimeout(1200);
    say(!early && /Nothing is answered/.test(await page.locator('.rbsa-bar span').innerText()), 'with nothing answered the button says so and downloads nothing');

    await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
    const items = page.locator('.rb-item');
    for (let at = 0; at < 3; at += 1) await items.nth(at).getByRole('radio').first().click();
    await page.waitForTimeout(600);

    // A reload keeps the answers (the browser's own storage), still with no network.
    await page.reload();
    await page.locator('.rb-item').first().waitFor({ timeout: 20000 });
    // The answered cards open folded, one line each that says what is chosen: three such lines are the three answers.
    const checked = await page.locator('.rb-foldline[data-answered=true]').count();
    say(checked === 3, `after a reload the three answers are still there (${checked} chosen)`);

    const submit = page.getByRole('button', { name: /Confirm all|Submit decisions/ });
    say(await submit.isEnabled(), 'Submit is enabled once every item has a choice');
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), submit.click()]);
    say(download.suggestedFilename() === `${round.id}.reply.json`, `pressing Submit offers the reply file (${download.suggestedFilename()})`);
    const replyPath = join(work, `reply-${name}.json`);
    await download.saveAs(replyPath);
    say(/Submitted/.test(await page.locator('.rbsa-bar span').innerText()), 'the bar says it was submitted and what to do next');
    say(seen.every((url) => url.startsWith('file:') || url.startsWith('blob:')), 'still no request outside the file after Submit');

    // The owner's side.
    const reply = JSON.parse(readFileSync(replyPath, 'utf8'));
    say(reply.round === round.id && reply.body.submit === true && Object.keys(reply.body.answers).length === 3, 'the reply names the round and carries the three answers and the Submit');
    const received = deciboard('receive', replyPath, roundPath);
    say(received.status === 0 && /3 of 3 items answered, status answered/.test(received.stdout), `receive wrote the answers file (${received.stdout.trim().split('\n')[0].replace(work, '…')})`);
    const read = deciboard('ask', roundPath, '--reuse', '--no-open');
    const decided = read.status === 0 ? JSON.parse(read.stdout) : {};
    say(decided.status === 'answered' && decided.decisions?.length === 3, `ask --reuse reads the decisions: ${decided.status}, ${decided.decisions?.length} of them`);
    const expected = first.options[0].value;
    say(decided.decisions?.every((decision) => decision.answer === expected), `each decision is the option that was clicked (${expected})`);
    const file = JSON.parse(readFileSync(answersPath, 'utf8'));
    say(Boolean(file.fingerprints) && Object.keys(file.fingerprints).length === 3, 'the host stamped the hashes itself (the page writes none), so a changed item is still noticed later');
  } catch (error) {
    say(false, `crashed: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
  }
  await browser.close();
}

for (const name of wanted) await prove(name);

// Refusals (the same for every engine).
const other = join(work, 'other.json');
const anyReply = readFileSync(join(work, `reply-${wanted.find((name) => existsSync(join(work, `reply-${name}.json`))) ?? 'chromium'}.json`), 'utf8');
writeFileSync(other, JSON.stringify({ ...JSON.parse(anyReply), round: 'another-round' }));
const wrong = deciboard('receive', other, roundPath);
check(wrong.status === 1 && /another-round/.test(wrong.stderr), 'a reply for another round is refused and says which');
writeFileSync(other, '{"hello":1}');
check(deciboard('receive', other, roundPath).status === 1, 'a file that is not a reply is refused');

rmSync(work, { recursive: true, force: true });
const failed = results.filter((entry) => !entry.ok);
console.log(`\nStandalone smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length > 0 ? 1 : 0);
