// node e2e/language-smoke.mjs   (needs `pnpm run build`)
// The language of the words of the board: the person's choice, then the round, then the browser, then English. living-docs-exempt — e2e script; docs/responsive-language.md.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'deciboard-language-'));
const base = JSON.parse(readFileSync(join(root, 'e2e/fixtures/api-style.round.json'), 'utf8'));
const children = [];

/** Presents a round (as the file says) and returns the address of its board. */
async function board(name, patch) {
  const round = { ...base, ...patch };
  if (patch.language === undefined) delete round.language;
  const path = join(work, `${name}.round.json`);
  writeFileSync(path, JSON.stringify(round));
  const child = spawn(process.execPath, [join(root, 'dist/cli.mjs'), 'ask', path, '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DECIBOARD_HEADLESS: '1' } });
  children.push(child);
  let err = '';
  child.stderr.on('data', (chunk) => (err += chunk));
  for (let i = 0; i < 100 && !/Board: (\S+)/.test(err); i++) await sleep(100);
  return /Board: (\S+)/.exec(err)?.[1];
}

const noLanguage = await board('none', { language: undefined });
const english = await board('en', { language: 'en' });
const browser = await chromium.launch({ headless: true });

/** Opens a board in a browser of its own (so its storage is its own) whose preferred language is `locale`. */
async function open(url, locale) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  return page;
}
const menuName = (page) => page.locator('.rb-fab button[aria-label="Ngôn ngữ"], .rb-fab button[aria-label="Language"]').first().getAttribute('aria-label');

async function finish() {
  for (const child of children) child.kill('SIGINT');
  await browser.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nLanguage smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  // N1: a round with no language follows the browser; a language the board has no words for gives English.
  check((await menuName(await open(noLanguage, 'vi-VN'))) === 'Ngôn ngữ', 'no language on the round, a Vietnamese browser: the words are Vietnamese');
  check((await menuName(await open(noLanguage, 'en-GB'))) === 'Language', 'no language on the round, an English browser: English');
  check((await menuName(await open(noLanguage, 'fr-FR'))) === 'Language', 'no language on the round, a French browser (no words for it): English');

  // N2: a round that says its language keeps it, whatever the browser prefers.
  check((await menuName(await open(english, 'vi-VN'))) === 'Language', 'the round says en, a Vietnamese browser: English (the round wins over the browser)');

  // N3: the person chooses: it wins over the round, it is remembered by the browser, and the status words follow it.
  const page = await open(english, 'vi-VN');
  await page.getByRole('button', { name: 'Language' }).click();
  const names = await page.getByRole('group', { name: 'Language' }).locator('button').allInnerTexts();
  check(JSON.stringify(names) === JSON.stringify(['English', 'Tiếng Việt']), `the list shows each language by its own name (${names})`);
  await page.getByRole('button', { name: 'Tiếng Việt' }).click();
  check((await menuName(page)) === 'Ngôn ngữ', 'choosing Tiếng Việt changes the words of the board at once');
  check((await page.locator('.rb-sidebar h1').innerText()) === base.title, 'the text of the round is not translated: the title stays as written');
  check((await page.evaluate(() => localStorage.getItem('deciboard.language'))) === 'vi', 'the choice is kept in the browser (localStorage deciboard.language)');
  await page.locator('details.rb-section').evaluateAll((sections) => sections.forEach((section) => (section.open = true)));
  await page.getByRole('radio').first().click();
  await sleep(1500);
  const saved = await page.locator('.rb-saved').first().innerText();
  check(/^Đã lưu vào /.test(saved), `the save status follows the language chosen (${saved})`);
  await page.reload({ waitUntil: 'networkidle' });
  check((await menuName(page)) === 'Ngôn ngữ', 'after a reload the choice is still there');
  await page.getByRole('button', { name: 'Ngôn ngữ' }).click();
  await page.getByRole('button', { name: 'English' }).click();
  check((await menuName(page)) === 'Language', 'and it can be changed back');
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
await finish();
