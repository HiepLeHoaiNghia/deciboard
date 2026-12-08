// plan: projects/deciboard/plans/tunnel-setup (P4). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { startTunnel, stopTunnel, tunnelState, type TunnelProcess } from '../tunnel/tunnel-run';
import { setupTunnel, type TunnelMachine } from '../tunnel/tunnel-setup';

type Reply = { content: { type: 'text'; text: string }[]; isError?: boolean };
const say = (value: unknown, isError = false): Reply => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }], ...(isError ? { isError } : {}) });

/**
 * Tools that set up the Cloudflare named tunnel for share links. `deciboard_tunnel_setup` goes as far as it can and stops at what only
 * the person can do (install, the browser login, the choice of an address): it says what in `next`, and calling it again with the same
 * arguments goes on from there.
 */
export function registerTunnelTools(server: McpServer, tunnel?: { machine: TunnelMachine; proc: TunnelProcess }): void {
  const none = (): Reply => say('No tunnel support here.', true);

  server.tool(
    'deciboard_tunnel_setup',
    'Set up a Cloudflare named tunnel from this machine\'s board port to an address on the person\'s domain, so share links keep working between runs. It checks what is already there and does the rest; it stops at what only the person can do and returns `ready: false` with `next` (one sentence: tell the person), `steps` (each done, needs-human, needs-input or failed) and the command to run. After the person did it, call this again with the same arguments: it continues. Needs the address (`hostname`) from the person; never invent one. Never ask for a Cloudflare password: the login happens in the browser.',
    {
      hostname: z.string().optional().describe('The address the board gets, on a domain of the person\'s Cloudflare account, for example decide.example.com. Ask the person; it is remembered after the first call.'),
      name: z.string().optional().describe('The name of the tunnel (default "deciboard").'),
      port: z.number().int().min(1).max(65535).optional().describe('The local port of the board (default 4747). The board must run on it: `deciboard open <round.json> --public-url https://<hostname> --port <port>`.'),
      login: z.boolean().optional().describe('Only after the person agreed: open the Cloudflare login in their browser and wait (up to `loginTimeoutSeconds`) until they finish it. Without it the call stops at the login and says so.'),
      loginTimeoutSeconds: z.number().int().min(30).max(600).optional().describe('How long to wait for the browser login (default 120).')
    },
    async ({ hostname, name, port, login, loginTimeoutSeconds = 120 }): Promise<Reply> => (tunnel ? say(await setupTunnel(tunnel.machine, { hostname, name, port, login, loginTimeoutMs: loginTimeoutSeconds * 1000 })) : none())
  );

  server.tool(
    'deciboard_tunnel_status',
    'Whether the tunnel is set up (address, name, port) and whether it runs in the background now.',
    {},
    async (): Promise<Reply> => (tunnel ? say(tunnelState(tunnel.machine, tunnel.proc)) : none())
  );

  server.tool(
    'deciboard_tunnel_run',
    'Start the set-up tunnel in the background, or stop it. Start only after `deciboard_tunnel_setup` said `ready: true`.',
    { action: z.enum(['start', 'stop']).describe('`start` runs cloudflared in the background (log in ~/.deciboard/tunnel.log); `stop` ends it.') },
    async ({ action }): Promise<Reply> => {
      if (!tunnel) return none();
      const done = action === 'start' ? startTunnel(tunnel.machine, tunnel.proc) : stopTunnel(tunnel.machine, tunnel.proc);
      return say(done.say, !done.ok);
    }
  );
}
