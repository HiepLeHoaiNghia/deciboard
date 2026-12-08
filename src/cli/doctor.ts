// plan: projects/deciboard/plans/tunnel-setup (P8). living-docs-exempt — this repo has no docs/features; README and docs/sharing.md are updated in the same change.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { installPlan } from '../tunnel/cloudflared-install';

import { defaultAssets } from './assets';
import type { Io, Result } from './io';
import { setupPending } from './setup';

export type DoctorParsed = { kind: 'doctor'; json: boolean } | { kind: 'error'; message: string };

const USAGE = 'Usage: deciboard doctor [--json]';

export function parseDoctor(args: string[]): DoctorParsed {
  const bad = args.find((arg) => arg !== '--json');
  return bad === undefined ? { kind: 'doctor', json: args.includes('--json') } : { kind: 'error', message: `${bad.startsWith('-') ? `Unknown option ${bad}.` : `doctor takes no argument, not "${bad}".`}\n${USAGE}` };
}

type State = 'ok' | 'todo' | 'broken';
type Check = { id: string; title: string; state: State; detail: string; fix?: string };
const MARK: Record<State, string> = { ok: '✓', todo: '!', broken: '✗' };
const MIN_NODE = 22;

/**
 * `deciboard doctor`: looks at what a new user needs (Node, the built board, the agents, a tunnel for share links) and says, for each,
 * whether it is fine and, when not, the one command that fixes it. It changes nothing.
 */
export async function runDoctor(args: Extract<DoctorParsed, { kind: 'doctor' }>, io: Io): Promise<Result> {
  const checks: Check[] = [];
  const major = Number(process.versions.node.split('.')[0]);
  checks.push(major >= MIN_NODE ? { id: 'node', title: 'Node.js', state: 'ok', detail: process.versions.node } : { id: 'node', title: 'Node.js', state: 'broken', detail: `${process.versions.node} is too old: Deciboard needs ${MIN_NODE} or newer.`, fix: 'Install Node.js 22+ (https://nodejs.org).' });

  const assets = io.commandDir ? defaultAssets(io.commandDir) : undefined;
  const built = assets !== undefined && existsSync(join(assets.boardDir, 'board.js')) && assets.pageScript !== null;
  checks.push(built ? { id: 'build', title: 'The board is built', state: 'ok', detail: assets.boardDir } : { id: 'build', title: 'The board is built', state: 'broken', detail: 'board.js or the page script is missing.', fix: 'From a source checkout: pnpm install && pnpm run build. From npm: npm install -g deciboard again.' });

  if (io.machine) {
    const pending = await setupPending(io.machine);
    checks.push(pending === 0 ? { id: 'agents', title: 'Your AI agents know Deciboard', state: 'ok', detail: 'rules, skill and MCP are set up' } : { id: 'agents', title: 'Your AI agents know Deciboard', state: 'todo', detail: `${pending} thing${pending === 1 ? '' : 's'} to set up`, fix: 'deciboard setup' });
  }

  if (io.cloudflared) {
    if (await io.cloudflared.has('cloudflared')) checks.push({ id: 'tunnel', title: 'A tunnel for share links (cloudflared)', state: 'ok', detail: 'installed; --share needs no account and no domain' });
    else {
      const plan = await installPlan(io.cloudflared);
      checks.push({ id: 'tunnel', title: 'A tunnel for share links (cloudflared)', state: 'todo', detail: 'not installed. Only needed for --share; the first --share offers to install it.', fix: 'command' in plan ? plan.text : plan.manual });
    }
  }

  const worst: State = checks.some((check) => check.state === 'broken') ? 'broken' : checks.some((check) => check.state === 'todo') ? 'todo' : 'ok';
  if (args.json) {
    io.out(`${JSON.stringify({ ok: worst === 'ok', checks }, null, 2)}\n`);
  } else {
    io.out(
      [
        ...checks.flatMap((check) => [`${MARK[check.state]} ${check.title}: ${check.detail}`, ...(check.fix && check.state !== 'ok' ? [`    fix: ${check.fix}`] : [])]),
        '',
        worst === 'ok' ? 'All good. To send a PM a link: deciboard open round.json --target <your app> --share' : 'Do the fixes above, then run `deciboard doctor` again.',
        ''
      ].join('\n')
    );
  }
  return { code: worst === 'ok' ? 0 : 1 };
}
