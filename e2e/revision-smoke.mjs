// node e2e/revision-smoke.mjs   (needs `pnpm run build`)
// living-docs-exempt — this repo has no docs/features; docs/board-help.md describes what this proves.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { LoggingMessageNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { chromium } from '@playwright/test';

import { check, results, until } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const cli = join(root, 'dist/cli.mjs');
const mcp = join(root, 'dist/mcp.mjs');
const source = join(root, 'e2e/fixtures/sample.round.json');
const [A, B] = JSON.parse(readFileSync(source, 'utf8')).items.map((item) => item.id);
const work = mkdtempSync(join(tmpdir(), 'deciboard-revision-'));
const home = join(work, 'home');
const browser = await chromium.launch({ headless: true });
const children = [];

const copyRound = (name) => {
  const path = join(work, `${name}.round.json`);
  copyFileSync(source, path);
  return path;
};
const fileOf = (roundPath) => JSON.parse(readFileSync(roundPath.replace(/\.json$/, '.answers.json'), 'utf8'));
const jsonOf = (text) => JSON.parse(text.slice(text.indexOf('{\n  "status"')));

/** Runs a command, collects its output, and says when it ends. */
function run(args) {
  const child = spawn(process.execPath, [cli, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DECIBOARD_HOME: home } });
  children.push(child);
  const seen = { out: '', err: '', code: null, endedAt: null };
  child.stdout.on('data', (d) => (seen.out += d));
  child.stderr.on('data', (d) => (seen.err += d));
  child.on('exit', (code) => {
    seen.code = code;
    seen.endedAt = Date.now();
  });
  return seen;
}
const boardOf = (seen) => until(async () => (seen.out + seen.err).match(/Board:\s+(http:\/\/127\.0\.0\.1:\d+\/__rb\/)/)?.[1] ?? null, 'the board address', 10000);
const card = (page, id) => page.locator(`div[data-item="${id}"]`);

/** The person: answers two items, asks for a revision of the first (a draft), then presses the final button. Returns the page and the moment of the click. living-docs-exempt — e2e script */
async function askForRevision(url) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // What the board sent and what came back, for the log of a command that does not end. living-docs-exempt — issue #43
  const trace = [];
  page.on('request', (r) => r.method() === 'POST' && r.url().includes('/__rb/answers') && trace.push(`POST answers submit=${/"submit":\s*true/.test(r.postData() ?? '')}`));
  page.on('response', (r) => r.request().method() === 'POST' && r.url().includes('/__rb/answers') && trace.push(`-> ${r.status()}`));
  page.on('requestfailed', (r) => trace.push(`FAILED ${r.method()} ${r.url().slice(-30)}: ${r.failure()?.errorText}`));
  page.on('console', (m) => m.type() === 'error' && trace.push(`console: ${m.text().slice(0, 140)}`));
  page.on('pageerror', (e) => trace.push(`pageerror: ${e.message.slice(0, 140)}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d) => (d.open = true)));
  for (const item of await page.locator('div[data-item]').all()) await item.locator('label.rb-choice').first().click(); // every item is answered or sent back before the final button opens; living-docs-exempt — e2e script
  await card(page, A).locator('button:has-text("Request change")').click();
  await card(page, A).locator('label:has-text("Unclear wording")').click();
  await card(page, A).locator('.rb-ia-note textarea').fill('say which database');
  await page.waitForTimeout(900);
  const clicked = Date.now();
  await page.getByRole('button', { name: /Send 1 change request/ }).click();
  return { page, clicked, trace };
}

async function finish() {
  for (const child of children) child.kill('SIGINT');
  await browser.close();
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nRevision smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

/** What the answers file says now, for the log of a command that did not end. living-docs-exempt — e2e script, issue #43 */
const statusOf = (roundPath) => {
  try {
    const file = fileOf(roundPath);
    return `${file.status} (feedback for: ${(file.feedback ?? []).map((entry) => entry.item).join(', ') || 'nothing'})`;
  } catch (error) {
    return `unreadable (${error instanceof Error ? error.message : String(error)})`;
  }
};

try {
  // J1/J2: ask and open --wait.
  for (const [name, argv] of [
    ['ask', (path) => ['ask', path, '--no-open']],
    ['open --wait', (path) => ['open', path, '--wait', '--port', '0']]
  ]) {
    const path = copyRound(name.replace(/\W/g, ''));
    const seen = run(argv(path));
    const url = await boardOf(seen);
    const { page, clicked, trace } = await askForRevision(url);
    const before = fileOf(path);
    const ended = await until(async () => seen.code !== null, `${name} to end`, 15000); // 15 s: the check below still wants under 2 s after the click. living-docs-exempt — e2e script
    if (!ended) {
      const saved = await page.locator('.rb-saved').first().textContent().catch(() => '(no status)');
      const send = await page.getByRole('button', { name: /Send 1 change request|Waiting|Confirm all|Submit/ }).first().evaluate((b) => `${b.textContent?.trim()} disabled=${b.disabled}`).catch(() => '(no button)');
      console.log(`  ----  ${name} did not end. stdout: ${JSON.stringify(seen.out.slice(-300))}  stderr (end): ${JSON.stringify(seen.err.slice(-500))}  answers file: ${statusOf(path)}\n  ----  the board: save status "${saved}", final button "${send}", requests: ${trace.join(' | ') || 'none'}`);
    }
    const took = seen.endedAt - clicked;
    check(seen.code === 6, `${name}: exit code 6 (got ${seen.code})`);
    check(took < 2000, `${name}: returned ${took} ms after the click (under 2000)`);
    const body = jsonOf(seen.out);
    check(body.status === 'revision-requested' && body.feedback?.length === 1 && body.feedback[0].item === A && body.feedback[0].note === 'say which database', `${name}: JSON status revision-requested with the feedback for ${A} only`);
    const file = fileOf(path);
    const answerOf = (f, id) => JSON.stringify(f.answers.find((entry) => entry.item === id));
    check(file.status === 'revision-requested' && typeof file.feedback[0].itemHash === 'string', `${name}: the file says revision-requested and the host stamped the item hash`);
    check(file.feedback.every((entry) => entry.item === A), `${name}: feedback is for ${A} only`);
    check(answerOf(file, A) === answerOf(before, A) && answerOf(file, A) !== 'undefined', `${name}: the answer to ${A} is kept, byte for byte`);
    check(answerOf(file, B) === answerOf(before, B) && answerOf(file, B) !== 'undefined', `${name}: so is every other answer (${B})`);
    check((await card(page, A).textContent()).includes('↻ Change · 1 reason'), `${name}: the card says Change with the reason count`);
    check((await page.locator(`.rb-ri[data-id="${A}"]`).getAttribute('data-status')) === 'revision', `${name}: and the item rail marks it`);
    await page.close();
  }

  // J3: presenting the round again.
  const path = copyRound('again');
  const first = run(['ask', path, '--no-open']);
  const { page: firstPage } = await askForRevision(await boardOf(first));
  await until(async () => first.code !== null, 'the first ask to end', 15000);
  await firstPage.close();
  const unchanged = run(['ask', path, '--no-open']);
  await until(async () => unchanged.code !== null, 'the unchanged presentation to end', 15000);
  check(unchanged.code === 4 && unchanged.err.includes(A) && /revis/i.test(unchanged.err), `presenting it again unchanged is refused with exit code 4 and names the item (got ${unchanged.code})`);
  const round = JSON.parse(readFileSync(path, 'utf8'));
  round.items[0].question = 'Which seat owns this decision, and why?';
  writeFileSync(path, JSON.stringify(round));
  const revised = run(['ask', path, '--no-open']);
  const revisedPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await revisedPage.goto(await boardOf(revised), { waitUntil: 'networkidle' });
  await revisedPage.evaluate(() => document.querySelectorAll('details.rb-section').forEach((d) => (d.open = true)));
  check(revised.code === null, 'after the item was revised, ask waits as usual');
  const text = await card(revisedPage, A).textContent();
  check(text.includes('Revised') && !text.includes('↻ Change'), 'the card shows the Revised badge and no longer says Change');
  check((await card(revisedPage, A).locator('input[type=radio]:checked').count()) === 0, 'its old answer is cleared: the person decides again');
  // The answered card opens folded: it is opened to see the radio that stayed chosen.
  await card(revisedPage, B).getByRole('button', { name: /^Expand / }).click();
  check((await card(revisedPage, B).locator('input[type=radio]:checked').count()) === 1, 'the answer to an item that did not change is kept');
  await revisedPage.close();

  // J2 (MCP): the tool.
  const mcpPath = copyRound('mcp');
  const transport = new StdioClientTransport({ command: process.execPath, args: [mcp], cwd: work, env: { ...process.env, DECIBOARD_HOME: home } });
  const client = new Client({ name: 'revision-smoke', version: '0.0.0' });
  const logs = [];
  client.setNotificationHandler(LoggingMessageNotificationSchema, (note) => logs.push(String(note.params.data)));
  await client.connect(transport);
  const pending = client.callTool({ name: 'deciboard_present_round', arguments: { roundPath: mcpPath, autoOpen: false } }, undefined, { timeout: 30000 });
  const mcpUrl = await until(async () => logs.join(' ').match(/(http:\/\/127\.0\.0\.1:\d+\/__rb\/)/)?.[1] ?? null, 'the MCP board address', 10000);
  const { clicked } = await askForRevision(mcpUrl);
  const result = await pending;
  const took = Date.now() - clicked;
  const body = JSON.parse(result.content[0].text);
  check(result.isError !== true && body.status === 'revision-requested' && body.feedback?.[0]?.item === A, 'MCP: the tool returns status revision-requested with the feedback, and it is not an error');
  check(took < 2000, `MCP: returned ${took} ms after the click (under 2000)`);
  await client.close().catch(() => {});
  await finish();
} catch (error) {
  console.error('Revision smoke crashed:', error);
  check(false, `unhandled: ${error.message}`);
  await finish();
}
