// plan: projects/deciboard/plans/share-link (P5). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import { resolve } from 'node:path';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { loadRound } from '../host/round-file';
import type { Registry } from '../registry/registry';
import { type ShareExpiry, type ShareStore, shareState } from '../share/share-store';

type Reply = { content: { type: 'text'; text: string }[]; isError?: boolean };
const say = (text: string, isError = false): Reply => ({ content: [{ type: 'text', text }], ...(isError ? { isError } : {}) });

const EXPIRES: Record<'never' | '7d' | 'submit', ShareExpiry> = { never: { kind: 'never' }, '7d': { kind: 'days', days: 7 }, submit: { kind: 'submit' } };
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

type Asked = { id: string; state: 'pending' | 'allowed' | 'denied'; url: string | null; access: string };

/**
 * Three tools for a link to a running board. Making a link is an outward action, so the tool only ASKS: the person sees the request on
 * the board and allows or denies it there; the agent gets the address only after Allow. Listing and stopping links need no such step
 * (they take nothing out of the board).
 */
export function registerShareTools(server: McpServer, deps: { registry?: Registry; shares?: ShareStore }): void {
  server.tool(
    'deciboard_share_create',
    'Ask to make a link for a board that is running, so someone outside this machine (for example a PM) can open it and decide. The board was started with a public address (`publicUrl`). The person sees the request on the board and must press Allow; this call waits for that and returns the link, or says it was denied or not answered. The board must be running: start it with `deciboard open <round.json> --public-url <origin>`, or call this next to a pending `deciboard_present_round`.',
    {
      roundPath: z.string().describe('The round file the board shows.'),
      access: z.enum(['view', 'answer']).optional().describe('`view` (default): the visitor reads but cannot answer. `answer`: the visitor may answer and submit.'),
      expires: z.enum(['never', '7d', 'submit']).optional().describe('When the link stops by itself: `7d` (default), `never`, or `submit` (once the round is submitted through it).'),
      note: z.string().max(300).optional().describe('Why you want to share it, in one sentence. The person reads it on the board.'),
      waitSeconds: z.number().int().min(5).max(600).optional().describe('How long to wait for the person (default 120).')
    },
    async ({ roundPath, access = 'view', expires = '7d', note, waitSeconds = 120 }): Promise<Reply> => {
      if (!deps.registry) return say('No board registry here: cannot find a running board.', true);
      const absRound = resolve(process.cwd(), roundPath);
      const board = deps.registry.list({ now: Date.now() }).find((entry) => entry.status !== 'stopped' && resolve(entry.roundPath) === absRound);
      if (!board) return say(`No board is running for ${absRound}. Start one with \`deciboard open ${roundPath} --public-url <origin>\` first.`, true);
      const base = `http://127.0.0.1:${board.port}/__rb/share-requests`;
      const sent = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ access, expiry: EXPIRES[expires], note }) }).catch(() => undefined);
      if (!sent) return say('The board did not answer. It may have stopped.', true);
      const asked = (await sent.json().catch(() => ({}))) as Asked & { error?: string };
      if (!sent.ok) return say(asked.error ?? `The board answered ${sent.status}.`, true);
      const until = Date.now() + waitSeconds * 1000;
      while (Date.now() < until) {
        await sleep(1000);
        const now = (await fetch(`${base}/${asked.id}`).then((reply) => reply.json()).catch(() => undefined)) as Asked | undefined;
        if (now?.state === 'allowed' && now.url) {
          return say(JSON.stringify({ status: 'allowed', url: now.url, access: now.access, expires, note: 'The link opens only while the board runs on the person\'s machine. Stop it with deciboard_share_revoke.' }, null, 2));
        }
        if (now?.state === 'denied') return say(JSON.stringify({ status: 'denied' }, null, 2));
      }
      return say(JSON.stringify({ status: 'waiting', note: `The person has not answered in ${waitSeconds} s. The request stays on the board (${board.url}); do not ask again, ask the person to open it.` }, null, 2));
    }
  );

  server.tool(
    'deciboard_share_list',
    'List the share links that are open (not stopped, not expired), for one round or for all of them. Tokens are never shown: only the id, the access, the expiry and how often each was opened.',
    { roundPath: z.string().optional().describe('Only the links of this round file.') },
    async ({ roundPath }): Promise<Reply> => {
      if (!deps.shares) return say('No link store here.', true);
      const roundId = roundPath ? (await loadRound(resolve(process.cwd(), roundPath))).id : undefined;
      const open = deps.shares.list(roundId).filter((record) => shareState(record) === 'active');
      return say(JSON.stringify(open.map((record) => ({ id: record.id, round: record.roundId, access: record.access, expiry: record.expiry, createdAt: new Date(record.createdAt).toISOString(), opened: record.opened })), null, 2));
    }
  );

  server.tool(
    'deciboard_share_revoke',
    'Stop sharing: the link with this id closes at once, also for a visitor who is on the board now.',
    { id: z.string().describe('The id from deciboard_share_list.') },
    async ({ id }): Promise<Reply> => {
      if (!deps.shares) return say('No link store here.', true);
      return deps.shares.revoke(id) ? say(JSON.stringify({ id, revoked: true })) : say(`No open link with id ${id}.`, true);
    }
  );
}
