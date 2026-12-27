import { openUrl } from '../host/open-url';
import { resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { defaultAssets } from '../cli/assets';
import { injectCookiesOf } from '../cli/inject-cookies';
import { type TargetHeaders, targetHeadersOf } from '../cli/target-headers';
import { VERSION } from '../cli/version'; // plan-exempt — one-line version fix. living-docs-exempt — no user-facing behavior to document
import { loadRound, RoundRefused } from '../host/round-file';
import { resolvePublicOrigins } from '../host/public-origins';
import { startHost } from '../host/server';
import { guardAnswered, pendingRevisionText, refusalText, statesWarning } from '../host/answered-guard'; // plan-exempt — a small part of issue 15
import { probeFields } from '../host/probe';
import { qualityGate } from '../host/quality-gate';
import type { History } from '../history/history';
import type { Registry } from '../registry/registry';
import { waitForOutcome } from '../host/wait-answers';
import { MCP_INSTRUCTIONS, PRESENT_TOOL_DESCRIPTION } from './instructions';

import type { ShareStore } from '../share/share-store';
import { registerShareTools } from './share-tools';
import { registerTunnelTools } from './tunnel-tools';
import type { TunnelProcess } from '../tunnel/tunnel-run';
import { savedTunnel, type TunnelMachine } from '../tunnel/tunnel-setup';
const openInBrowser = (url: string): void => void openUrl(url);
// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.

export function createDeciboardMcpServer(commandDir: string = process.cwd(), registry?: Registry, history?: History, rulesDir?: string, shares?: ShareStore, tunnel?: { machine: TunnelMachine; proc: TunnelProcess }): McpServer {
  const server = new McpServer(
    { name: 'deciboard', version: VERSION },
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
      injectCookie: z.string().optional().describe('Only with `target`: cookie(s) set in the browser via Set-Cookie on proxied HTML responses and forwarded upstream, for client-side SPAs that read document.cookie, for example "jwt=<dev token>" or "a=1; b=2". Use a short-lived dev session only; prefer `cookie` for HttpOnly SSR sessions.'),
      publicUrl: z.string().optional().describe('Optional public origin (e.g. https://board.trycloudflare.com) when sharing the local board through a tunnel or reverse proxy. With `target` and no `publicFrameUrl`, serves board and proxied page on one origin.'),
      publicFrameUrl: z.string().optional().describe('Optional second public origin for the proxied frame (requires `publicUrl` and `target`), preserving two-origin isolation across two tunnels.')
    },
    async ({ roundPath, target, autoOpen = true, reuse, fresh, headers, cookie, injectCookie, publicUrl, publicFrameUrl }) => {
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
        const checkedOrigins = resolvePublicOrigins(
          { publicUrl, publicFrameUrl },
          { target: Boolean(target), inject: true },
          { publicUrl: 'publicUrl', publicFrameUrl: 'publicFrameUrl', target: 'target', noInject: 'inject: false' }
        );
        if ('problem' in checkedOrigins) {
          return { content: [{ type: 'text', text: checkedOrigins.problem }], isError: true };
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
          const warning = statesWarning(guard.states); // living-docs-exempt — docs/stale-answers.md
          const reused = { status: 'answered', reused: true, url: null, roundId: round.id, title: round.title, decisions: guard.answers, answerStates: guard.states, ...(warning ? { warning } : {}) };
          return { content: [{ type: 'text', text: JSON.stringify(reused, null, 2) }] };
        }
        const host = await startHost({
          roundPath: absRound,
          target,
          targetHeaders,
          injectCookies,
          publicUrl: checkedOrigins.origins.publicOrigin,
          publicFrameUrl: checkedOrigins.origins.publicFrameOrigin,
          port: 0,
          assets: defaultAssets(commandDir),
          registry,
          history,
          shares,
          shareHint: tunnel ? savedTunnel(tunnel.machine) : undefined
        });

        // (the call blocks until then), also when no browser can be opened (remote machine, autoOpen: false).
        const boardUrl = host.url;
        process.stderr.write(`deciboard: board at ${boardUrl}\n`);
        await server.server
          .sendLoggingMessage({ level: 'info', logger: 'deciboard', data: `Deciboard board: ${boardUrl}` })
          .catch(() => undefined);
        if (host.publicUrl) {
          process.stderr.write(`deciboard: public at ${host.publicUrl}\n`);
          await server.server
            .sendLoggingMessage({ level: 'info', logger: 'deciboard', data: `Deciboard public: ${host.publicUrl}` })
            .catch(() => undefined);
        }
        if (host.publicFrameUrl && host.proxyUrl) {
          process.stderr.write(`deciboard: proxy at ${host.proxyUrl} (public frame: ${host.publicFrameUrl})\n`);
          await server.server
            .sendLoggingMessage({ level: 'info', logger: 'deciboard', data: `Deciboard proxy: ${host.proxyUrl} (public frame: ${host.publicFrameUrl})` })
            .catch(() => undefined);
        }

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

  registerShareTools(server, { registry, shares });
  registerTunnelTools(server, tunnel);

  return server;
}
