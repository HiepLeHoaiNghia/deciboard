import { openUrl } from '../host/open-url';
import { resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { defaultAssets } from '../cli/assets';
import { injectCookiesOf } from '../cli/inject-cookies';
import { type TargetHeaders, targetHeadersOf } from '../cli/target-headers';
import { loadRound, RoundRefused } from '../host/round-file';
import { startHost } from '../host/server';
import { guardAnswered, pendingRevisionText, refusalText } from '../host/answered-guard';
import { probeFields } from '../host/probe';
import { qualityGate } from '../host/quality-gate';
import type { History } from '../history/history';
import type { Registry } from '../registry/registry';
import { waitForOutcome } from '../host/wait-answers';
import { MCP_INSTRUCTIONS, PRESENT_TOOL_DESCRIPTION } from './instructions';

const openInBrowser = (url: string): void => void openUrl(url);

export function createDeciboardMcpServer(commandDir: string = process.cwd(), registry?: Registry, history?: History, rulesDir?: string): McpServer {
  const server = new McpServer(
    { name: 'deciboard', version: '0.1.0' },
    { capabilities: { logging: {} }, instructions: MCP_INSTRUCTIONS }
  );

  // Tool 1: deciboard_present_round — Opens interactive board and returns human choices directly
  server.tool(
    'deciboard_present_round',
    PRESENT_TOOL_DESCRIPTION,
    {
      roundPath: z.string().describe('Path to the round.json file containing architecture, database, or UI decisions.'),
      target: z.string().optional().describe('Optional URL to proxy side-by-side for live DOM inspection. Omit for architecture/DB.'),
      autoOpen: z.boolean().optional().describe('Whether to automatically launch the default browser tab. Defaults to true.'),
      reuse: z.boolean().optional().describe('Only after asking the person: the round already has answers and they want to keep them. Returns the old decisions without a board.'),
      fresh: z.boolean().optional().describe('Only after asking the person: the round already has answers and they want to be asked again. The old answers file is kept under a new name.'),
      headers: z.record(z.string(), z.string()).optional().describe('Only with `target`: headers added to every request to the page under review, for a page behind a login, for example {"Authorization": "Bearer <dev token>"}.'),
      cookie: z.string().optional().describe('Only with `target`: a server-side cookie added to every upstream request to the page under review, for example "sid=<dev session>". Never emitted as Set-Cookie to the browser (safe for HttpOnly SSR sessions).'),
      injectCookie: z.string().optional().describe('Only with `target`: cookie(s) set in the browser via Set-Cookie on proxied HTML responses and forwarded upstream, for client-side SPAs that read document.cookie, for example "jwt=<dev token>" or "a=1; b=2". Use a short-lived dev session only; prefer `cookie` for HttpOnly SSR sessions.')
    },
    async ({ roundPath, target, autoOpen = true, reuse, fresh, headers, cookie, injectCookie }) => {
      try {
        let targetHeaders: TargetHeaders | undefined;
        if (headers || cookie) {
          if (!target) return { content: [{ type: 'text', text: 'headers and cookie go to the page under review: give target too.' }], isError: true };
          const checked = targetHeadersOf([...Object.entries(headers ?? {}), ...(cookie ? [['cookie', cookie] as [string, string]] : [])]);
          if ('problem' in checked) return { content: [{ type: 'text', text: checked.problem }], isError: true };
          targetHeaders = checked.headers;
        }
        let injectCookies: string[] | undefined;
        if (injectCookie !== undefined) {
          if (!target) return { content: [{ type: 'text', text: 'injectCookie goes to the page under review: give target too.' }], isError: true };
          const checked = injectCookiesOf([injectCookie], 'injectCookie');
          if ('problem' in checked) return { content: [{ type: 'text', text: checked.problem }], isError: true };
          injectCookies = checked.cookies;
        }
        const absRound = resolve(process.cwd(), roundPath);
        const round = await loadRound(absRound);
        const quality = qualityGate(round, target, rulesDir);
        if (quality.refusal) {
          return { content: [{ type: 'text', text: quality.refusal }], isError: true };
        }
        for (const line of quality.warnings) {
          process.stderr.write(`deciboard: ${line}\n`);
          await server.server.sendLoggingMessage({ level: 'warning', logger: 'deciboard', data: line }).catch(() => undefined);
        }
        const guard = await guardAnswered(absRound, round, { reuse, fresh });
        if (guard.action === 'invalid') {
          return { content: [{ type: 'text', text: guard.message }], isError: true };
        }
        if (guard.action === 'refuse') {
          return { content: [{ type: 'text', text: refusalText('mcp', guard.answersPath) }], isError: true };
        }
        if (guard.action === 'pending-revision') {
          return { content: [{ type: 'text', text: pendingRevisionText(guard.answersPath, guard.items) }], isError: true };
        }
        if (guard.action === 'reuse') {
          const reused = { status: 'answered', reused: true, url: null, roundId: round.id, title: round.title, decisions: guard.answers };
          return { content: [{ type: 'text', text: JSON.stringify(reused, null, 2) }] };
        }
        const host = await startHost({
          roundPath: absRound,
          target,
          targetHeaders,
          injectCookies,
          port: 0,
          assets: defaultAssets(commandDir),
          registry,
          history
        });

        // (the call blocks until then), also when no browser can be opened (remote machine, autoOpen: false).
        const boardUrl = host.url;
        process.stderr.write(`deciboard: board at ${boardUrl}\n`);
        await server.server
          .sendLoggingMessage({ level: 'info', logger: 'deciboard', data: `Deciboard board: ${boardUrl}` })
          .catch(() => undefined);

        if (autoOpen) {
          openInBrowser(host.url);
        }

        const outcome = await waitForOutcome({ answersPath: host.answersPath, round });

        // Close host once completed
        await host.close();

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                status: outcome.status,
                url: boardUrl,
                roundId: round.id,
                title: round.title,
                decisions: outcome.answers,
                ...(outcome.status === 'revision-requested' ? { feedback: outcome.feedback } : {}),
                ...probeFields(host.probe()),
                ...(guard.keptAs ? { keptAs: guard.keptAs } : {})
              }, null, 2)
            }
          ]
        };
      } catch (err: unknown) {
        if (err instanceof RoundRefused) {
          return {
            content: [{ type: 'text', text: `Round validation failed:\n${err.lines.join('\n')}` }],
            isError: true
          };
        }
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text', text: `Deciboard error: ${msg}` }],
          isError: true
        };
      }
    }
  );

  // Tool 2: deciboard_validate_round
  server.tool(
    'deciboard_validate_round',
    'Validates a round.json file and returns whether it is ready for review.',
    { roundPath: z.string().describe('Path to the round JSON file to validate.') },
    async ({ roundPath }) => {
      try {
        const absRound = resolve(process.cwd(), roundPath);
        const round = await loadRound(absRound);
        return {
          content: [
            {
              type: 'text',
              text: `Valid round: "${round.id}" has ${round.items.length} items across ${round.groups.length} groups.`
            }
          ]
        };
      } catch (err: unknown) {
        if (err instanceof RoundRefused) {
          return {
            content: [{ type: 'text', text: `Invalid round:\n${err.lines.join('\n')}` }],
            isError: true
          };
        }
        return { content: [{ type: 'text', text: String(err) }], isError: true };
      }
    }
  );

  return server;
}
