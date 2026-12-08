// node e2e/mcp-smoke.mjs   (needs `pnpm run build`; a human is simulated with Playwright)
import { execSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { LoggingMessageNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { chromium } from '@playwright/test';

import { check, results } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const mcp = resolve(here, '../dist/mcp.mjs');
const work = mkdtempSync(join(tmpdir(), 'deciboard-mcp-'));
copyFileSync(join(here, 'fixtures/api-style.round.json'), join(work, 'round.json'));
writeFileSync(join(work, 'bad.round.json'), JSON.stringify({ id: 'bad', title: 'No items' }));

const transport = new StdioClientTransport({ command: process.execPath, args: [mcp], cwd: work });
const client = new Client({ name: 'mcp-smoke', version: '0.0.0' });
const logs = [];
client.setNotificationHandler(LoggingMessageNotificationSchema, (note) => {
  logs.push(String(note.params.data));
});
const browser = await chromium.launch({ headless: true });

async function finish() {
  await browser.close().catch(() => {});
  await client.close().catch(() => {});
  rmSync(work, { recursive: true, force: true });
  const failed = results.filter((r) => !r.ok);
  console.log(`\nMCP smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  await client.connect(transport);
  const tools = (await client.listTools()).tools.map((t) => t.name);
  check(tools.includes('deciboard_present_round'), 'server lists deciboard_present_round');
  check(tools.includes('deciboard_validate_round'), 'server lists deciboard_validate_round');

  // Negative: a round that fails the schema is refused, and the refusal is an error result (not a hang).
  const refused = await client.callTool(
    { name: 'deciboard_present_round', arguments: { roundPath: 'bad.round.json', autoOpen: false } },
    undefined,
    { timeout: 15000 }
  );
  check(refused.isError === true, 'a round that fails the schema comes back as isError');
  check(/validation failed/i.test(refused.content[0].text), 'the refusal says why ("validation failed")');
  const noTarget = await client.callTool({ name: 'deciboard_present_round', arguments: { roundPath: 'round.json', autoOpen: false, cookie: 'sid=1' } }, undefined, { timeout: 15000 });
  check(noTarget.isError === true && /give target too/i.test(noTarget.content[0].text), 'a cookie without a target is refused, and the refusal says so');
  const badHeader = await client.callTool({ name: 'deciboard_present_round', arguments: { roundPath: 'round.json', autoOpen: false, target: 'http://127.0.0.1:1/', headers: { Host: 'secret-value-123' } } }, undefined, { timeout: 15000 });
  check(badHeader.isError === true && /cannot be given/i.test(badHeader.content[0].text) && !badHeader.content[0].text.includes('secret-value-123'), 'a header deciboard owns is refused, and the refusal never holds the value');

  // Positive: present the round, answer it as a person would, read the decision back.
  const pending = client.callTool(
    { name: 'deciboard_present_round', arguments: { roundPath: 'round.json', autoOpen: false } },
    undefined,
    { timeout: 60000 }
  );
  let url = null;
  for (let i = 0; i < 40 && !url; i++) {
    await new Promise((done) => setTimeout(done, 300));
    try {
      // lsof does not exist on Windows: its netstat lists the same thing (the lines of the sockets that this server process listens on).
      const out =
        process.platform === 'win32'
          ? execSync('netstat -ano -p tcp', { encoding: 'utf8' }).split('\n').filter((line) => /LISTENING/.test(line) && new RegExp(`\\s${transport.pid}\\s*$`).test(line)).join('\n')
          : execSync(`lsof -nP -iTCP -sTCP:LISTEN -a -p ${transport.pid}`, { encoding: 'utf8' });
      const match = out.match(/127\.0\.0\.1:(\d+)/);
      url = match ? `http://127.0.0.1:${match[1]}/__rb/` : null;
    } catch {
      url = null;
    }
  }
  check(Boolean(url), 'the tool opens a board on a loopback port');
  const port = url ? new URL(url).port : '';
  check(logs.some((line) => line.includes(`:${port}/`)), 'the board address reaches the client BEFORE the round is answered (log notification)');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.locator('div[data-item="API-1"] label:has-text("GraphQL")').click();
  await page.getByRole('button', { name: /Confirm all|Submit decisions/ }).click(); // the person decides, then submits (#53) living-docs-exempt — e2e script
  await page.waitForTimeout(1200);

  const result = await pending;
  const body = JSON.parse(result.content[0].text);
  check(result.isError !== true && body.status === 'answered', 'the call returns once the round is answered');
  check(body.decisions?.[0]?.item === 'API-1' && body.decisions?.[0]?.answer === 'graphql', 'the decision read back is the one chosen (graphql)');
  check(typeof body.url === 'string' && body.url.includes(`:${port}/`), 'the final result carries the board url');
  const again = await client.callTool({ name: 'deciboard_present_round', arguments: { roundPath: 'round.json', autoOpen: false } }, undefined, { timeout: 15000 });
  check(again.isError === true && /ask the person/i.test(again.content[0].text), 'J1: asking an answered round again is refused, and the refusal tells the agent to ask the person');
  const kept = await client.callTool({ name: 'deciboard_present_round', arguments: { roundPath: 'round.json', autoOpen: false, reuse: true } }, undefined, { timeout: 15000 });
  const keptBody = JSON.parse(kept.content[0].text);
  check(keptBody.reused === true && keptBody.url === null && keptBody.decisions?.[0]?.answer === 'graphql', 'J1: reuse returns the old decision (graphql) with no board');
  const fresh = client.callTool({ name: 'deciboard_present_round', arguments: { roundPath: 'round.json', autoOpen: false, fresh: true } }, undefined, { timeout: 60000 });
  let freshUrl = null;
  for (let i = 0; i < 40 && !freshUrl; i++) {
    await new Promise((done) => setTimeout(done, 300));
    try {
      const out = execSync(`lsof -nP -iTCP -sTCP:LISTEN -a -p ${transport.pid}`, { encoding: 'utf8' });
      const match = out.match(/127\.0\.0\.1:(\d+)/);
      freshUrl = match ? `http://127.0.0.1:${match[1]}/__rb/` : null;
    } catch {
      freshUrl = null;
    }
  }
  check(Boolean(freshUrl), 'J1: fresh opens a new board');
  const page2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page2.goto(freshUrl, { waitUntil: 'networkidle' });
  await page2.locator('div[data-item="API-1"] label:has-text("REST")').click();
  await page2.getByRole('button', { name: /Confirm all|Submit decisions/ }).click();
  await page2.waitForTimeout(1200);
  const freshBody = JSON.parse((await fresh).content[0].text);
  check(freshBody.decisions?.[0]?.answer === 'rest' && /answers\.\d{8}T\d{6}Z\.json$/.test(freshBody.keptAs ?? ''), 'J1: fresh returns the new answer (rest) and names the kept file');
  await finish();
} catch (error) {
  console.error('MCP smoke crashed:', error);
  check(false, `unhandled: ${error.message}`);
  await finish();
}
