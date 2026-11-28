import { execFile } from 'node:child_process';
import { sep } from 'node:path';
import { promisify } from 'node:util';

import type { GivenDecision } from './types';

const run = promisify(execFile);

export interface ProcInfo {
  pid: number;
  cwd: string;
  listenPorts: number[];
}

export interface OptionChoice {
  item: string;
  value: string;
  label: string;
}

interface RoundLike {
  items: { id: string; options?: { value: string; label: string }[] }[];
}

const insideSandbox = (cwd: string, sandbox: string): boolean => cwd === sandbox || cwd.startsWith(sandbox + sep);

/**
 * The port of the board that belongs to this run: a listening process whose working folder is inside the sandbox.
 * Matching by folder (never by command name) is what stops the simulated person from answering another project's board.
 */
export function pickBoardPort(processes: ProcInfo[], sandbox: string): number | undefined {
  return processes.find((proc) => insideSandbox(proc.cwd, sandbox) && proc.listenPorts.length > 0)?.listenPorts[0];
}

/** The options of an item that are real choices: the board's "no preference" choice always has the value `none`. */
const realOptions = (item: RoundLike['items'][number]) => (item.options ?? []).filter((option) => option.value !== 'none');

/** For each item the last real option, so the person differs from a recommended first pick. */
export function lastOptionPerItem(round: RoundLike): OptionChoice[] {
  return round.items.flatMap((item) => {
    const last = realOptions(item).at(-1);
    return last ? [{ item: item.id, value: last.value, label: last.label }] : [];
  });
}

/** What the person chose, in the shape the scorer wants, with the real options they did not choose. */
export function givenDecisions(round: RoundLike): GivenDecision[] {
  return round.items.flatMap((item) => {
    const options = realOptions(item);
    const last = options.at(-1);
    return last
      ? [{ item: item.id, answer: last.value, label: last.label, otherLabels: options.slice(0, -1).map((option) => option.label) }]
      : [];
  });
}

const text = async (command: string, args: string[]): Promise<string> => {
  try {
    return (await run(command, args, { encoding: 'utf8', timeout: 10_000 })).stdout;
  } catch (error) {
    // lsof exits 1 when it finds nothing
    return error instanceof Error && 'stdout' in error && typeof error.stdout === 'string' ? error.stdout : '';
  }
};

/** Every process listening on a loopback TCP port, with its working folder. */
export async function listLoopbackListeners(): Promise<ProcInfo[]> {
  const listening = (await text('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'])).split('\n');
  const portsByPid: Record<number, number[]> = {};
  let pid = 0;
  for (const line of listening) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    const match = line.startsWith('n') ? /^n(?:127\.0\.0\.1|\[::1\]|localhost|\*):(\d+)$/.exec(line) : null;
    if (match && pid) (portsByPid[pid] ??= []).push(Number(match[1]));
  }
  return Promise.all(
    Object.entries(portsByPid).map(async ([id, listenPorts]) => {
      const cwdLine = (await text('lsof', ['-a', '-p', id, '-d', 'cwd', '-Fn'])).split('\n').find((line) => line.startsWith('n'));
      return { pid: Number(id), cwd: cwdLine ? cwdLine.slice(1) : '', listenPorts };
    })
  );
}

/** Opens the board at `url`, reads its items and options from the page, and chooses the last real option of each as a person would. */
export async function answerBoard(url: string): Promise<GivenDecision[]> {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(url, { waitUntil: 'networkidle' });
    const shown: RoundLike = {
      items: await page.locator('div[data-item]').evaluateAll((nodes) =>
        nodes.map((node) => ({
          id: node.getAttribute('data-item') ?? '',
          options: [...node.querySelectorAll('label.rb-choice')].map((label) => ({
            value: label.querySelector('input')?.value ?? '',
            label: (label.textContent ?? '').replace(/\s+/g, ' ').replace(/\s*Recommended\s*$/i, '').trim()
          }))
        }))
      )
    };
    for (const choice of lastOptionPerItem(shown)) {
      await page.locator(`div[data-item="${choice.item}"] label.rb-choice:has(input[value="${choice.value}"])`).first().click();
    }
    // Since #53 `ask` returns only after Submit: a person who chooses and walks away leaves the agent waiting. (A board of an older package has no button.)
    const submit = page.getByRole('button', { name: 'Submit decisions' });
    if ((await submit.count()) > 0) await submit.click();
    await page.waitForTimeout(1200);
    return givenDecisions(shown);
  } finally {
    await browser.close();
  }
}

/** Every loopback port listened on by a process whose working folder is inside the sandbox (the board, and a dev server the agent started). */
export const sandboxPorts = (processes: ProcInfo[], sandbox: string): number[] =>
  processes.filter((proc) => insideSandbox(proc.cwd, sandbox)).flatMap((proc) => proc.listenPorts);

/** `true` when the port is a board of this product (`GET /__rb/identity` answers with an id), `false` when something else answers, `undefined` when nothing does yet. */
async function isBoard(port: number): Promise<boolean | undefined> {
  try {
    const reply = await fetch(`http://127.0.0.1:${port}/__rb/identity`, { signal: AbortSignal.timeout(1500) });
    const body: unknown = await reply.json().catch(() => undefined);
    return reply.ok && typeof body === 'object' && body !== null && 'id' in body && typeof body.id === 'string';
  } catch {
    return undefined;
  }
}

/**
 * Waits for a board to appear in `sandbox` and answers each one it sees once, until `signal` aborts. A sandbox may also hold a dev server
 * the agent started (a scenario with an app): only a port that answers as a board is answered.
 */
export async function answerBoardsOf(
  sandbox: string,
  signal: AbortSignal,
  onAnswered: (decisions: GivenDecision[]) => void
): Promise<void> {
  const done: number[] = [];
  while (!signal.aborted) {
    for (const port of sandboxPorts(await listLoopbackListeners(), sandbox)) {
      if (done.includes(port)) continue;
      const board = await isBoard(port);
      if (board === undefined) continue;
      done.push(port);
      if (board) onAnswered(await answerBoard(`http://127.0.0.1:${port}/__rb/`));
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
