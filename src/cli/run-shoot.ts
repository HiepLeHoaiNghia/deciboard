// living-docs-exempt — this repo has no docs/features; docs/page-device.md is updated in the same change. plan-exempt — issue 39
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { shotsDirOf } from '../host/shots';
import { loadRound, RoundRefused } from '../host/round-file';
import type { Item, Option } from '../core/round-types';

import { type Io, refused, type Result } from './io';
import { INSTALL_HINT, loadPlaywright, type Playwright, type ShootPage } from './shoot-playwright';
import { attachShots, planShots } from './shoot-plan';
import type { ShootParsed } from './shoot-args';

/** How long the page gets to settle after its operations, in milliseconds. */
const SETTLE_MS = 400;

type Wish = { itemId: string; steps: Item['steps']; ops: Option['ops'] };

/** In the page: do the steps of the item, apply the operations of the option, and say when the page has applied them. */
const applyInPage = ({ itemId, steps, ops }: Wish): Promise<unknown> =>
  new Promise((done) => {
    const listen = (event: MessageEvent) => {
      const data = event.data as { source?: string; message?: { type?: string } } | null;
      if (data?.source === 'review-board-page' && data.message?.type === 'opsApplied') {
        window.removeEventListener('message', listen);
        done(true);
      }
    };
    window.addEventListener('message', listen);
    const post = (message: unknown) => window.postMessage({ source: 'review-board', message }, '*');
    if (steps) post({ type: 'runSteps', itemId, steps });
    post({ type: 'applyOps', itemId, ops });
  });

async function pictureOf(page: ShootPage, url: string, script: string, wish: Wish, file: string): Promise<void> {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 }).catch(() => page.goto(url, { waitUntil: 'load', timeout: 30_000 }));
  await page.addScriptTag({ content: script });
  await page.evaluate(applyInPage, wish);
  await page.waitForTimeout(SETTLE_MS);
  await page.screenshot({ path: file });
}

/** `deciboard shoot`: a picture of every option of every `ui` item that changes the page, as a device shows the page, saved next to the round. */
export async function runShoot(args: Extract<ShootParsed, { kind: 'shoot' }>, io: Io, cwd = process.cwd()): Promise<Result> {
  let round;
  try {
    round = await loadRound(args.round);
  } catch (error) {
    if (error instanceof RoundRefused) return refused(io, error);
    throw error;
  }
  const playwright: Playwright | undefined = await loadPlaywright(cwd);
  if (!playwright) {
    io.err(`${INSTALL_HINT}\n`);
    return { code: 1 };
  }
  const device = playwright.devices[args.device];
  if (!device) {
    const names = Object.keys(playwright.devices).filter((name) => !name.endsWith('landscape'));
    io.err(`"${args.device}" is not a device Playwright knows. Some that it does: ${names.slice(0, 12).join(', ')}.\n`);
    return { code: 2 };
  }
  const plan = planShots(round);
  if (plan.length === 0) {
    io.err('Nothing to shoot: no ui item has an option with "ops".\n');
    return { code: 1 };
  }
  if (!io.assets.pageScript) {
    io.err('The page script (review-board-page.js) is not built.\n');
    return { code: 1 };
  }
  const script = await readFile(io.assets.pageScript, 'utf8');
  const dir = shotsDirOf(resolve(args.round));
  await mkdir(dir, { recursive: true });
  const engines = { webkit: playwright.webkit, firefox: playwright.firefox };
  const engine = engines[device.defaultBrowserType as 'webkit' | 'firefox'] ?? playwright.chromium;
  const browser = await engine.launch().catch((error: Error) => {
    io.err(`Could not start the browser for ${args.device}: ${error.message.split('\n')[0]}\n${INSTALL_HINT}\n`);
    return undefined;
  });
  if (!browser) return { code: 1 };
  const taken: Array<{ item: string; option: string; file: string }> = [];
  try {
    const context = await browser.newContext({ ...device, ...(args.targetHeaders ? { extraHTTPHeaders: args.targetHeaders } : {}) });
    for (const { item, option, file } of plan) {
      const page = await context.newPage();
      const url = new URL(item.state ?? '', args.target).href;
      await pictureOf(page, url, script, { itemId: item.id, steps: item.steps, ops: option.ops }, join(dir, file));
      await page.close();
      taken.push({ item: item.id, option: option.value, file });
      io.err(`Shot ${item.id} / ${option.value} -> ${join(dir, file)}\n`);
    }
  } catch (error) {
    io.err(`Stopped after ${taken.length} of ${plan.length} pictures: ${(error as Error).message.split('\n')[0]}\n`);
    return { code: 1 };
  } finally {
    await browser.close();
  }
  if (args.write) {
    const raw = JSON.parse(await readFile(args.round, 'utf8'));
    await writeFile(args.round, `${JSON.stringify(attachShots(raw, taken), null, 2)}\n`);
  }
  io.out(`${JSON.stringify({ device: args.device, folder: dir, shots: taken, written: args.write }, null, 2)}\n`);
  return { code: 0 };
}
