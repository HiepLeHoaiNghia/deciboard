// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

import { hostAllowed, isForeign, pathnameOf, reply } from './http-util';
import { proxyRequest, proxyUpgrade } from './proxy';
import { withoutShareCookie } from './share-gate';

export type ProxyServer = { origin: string; close: () => Promise<void> };

type Options = {
  target: URL;
  /** The path of the page script (the proxy serves it, since the page asks for it on its own origin) and what it answers. */
  scriptPath: string;
  script: () => Promise<string | Buffer>;
  targetHeaders?: Record<string, string>;
  injectCookies?: string[];
  /** Optional public origin (`--public-frame-url`) forwarded to this proxy over a second tunnel. */
  publicOrigin?: string;
  /** The origins of the board: the only page allowed to frame what the proxy serves. */
  boardOrigins: () => string[];
};

type UpgradeOptions = {
  target: URL;
  targetHeaders?: Record<string, string>;
  injectCookies?: string[];
  own: () => readonly string[];
  parents: () => readonly string[];
  rejectPath?: (path: string) => boolean;
  /** A last say on a socket (the share gate): `false` closes it. */
  allow?: (req: IncomingMessage) => boolean;
};

/** Forwards WebSocket / HTTP upgrades on `server` to `target` after Host and Origin/Fetch-Metadata checks, returning a cleanup hook. */
export function attachProxyUpgrades(server: Server, options: UpgradeOptions): () => void {
  const sockets = new Set<Socket>();
  server.on('upgrade', (req, socket: Socket, head) => {
    const own = options.own();
    if (!hostAllowed(req.headers.host, own)) {
      return void socket.destroy();
    }
    const path = pathnameOf(req.url);
    if (path === null || options.rejectPath?.(path) || isForeign(req.headers, own, options.parents()) || options.allow?.(req) === false) {
      return void socket.destroy();
    }
    const cookie = withoutShareCookie(req.headers.cookie);
    if (cookie === undefined) delete req.headers.cookie;
    else req.headers.cookie = cookie;
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    proxyUpgrade(req, socket, head, options.target, options.targetHeaders, options.injectCookies);
  });
  return () => sockets.forEach((socket) => socket.destroy());
}

/**
 * The page under review is served from an origin of its own (another port of 127.0.0.1), not from the board's. Two origins are what
 * keeps a script of that page (or of anything it loads) from reading the board, calling its answers endpoint or reaching into
 * `window.parent`: the browser refuses all three across origins, so nothing in the page under review can answer for the person.
 */
export async function startProxyServer(options: Options): Promise<ProxyServer> {
  let own: string[] = [];

  const server = createServer((req, res) => {
    if (!hostAllowed(req.headers.host, own)) {
      return reply(
        res,
        403,
        'text/plain',
        options.publicOrigin
          ? 'This host answers only to 127.0.0.1, localhost and its public frame URL.'
          : 'This host answers only to 127.0.0.1 and localhost.'
      );
    }
    const path = pathnameOf(req.url);
    if (path === null) {
      return reply(res, 400, 'text/plain', 'Invalid request path.');
    }
    if (req.method === 'GET' && path === options.scriptPath) {
      return void options.script().then((body) => reply(res, 200, 'text/javascript; charset=utf-8', body));
    }
    const parents = options.boardOrigins();
    if (isForeign(req.headers, own, parents)) {
      return reply(res, 403, 'text/plain', 'A page of another site may not use this proxy.');
    }
    proxyRequest(req, res, options.target, options.scriptPath, options.targetHeaders, parents.join(' '), options.injectCookies);
  });

  const closeUpgrades = attachProxyUpgrades(server, {
    target: options.target,
    targetHeaders: options.targetHeaders,
    injectCookies: options.injectCookies,
    own: () => own,
    parents: options.boardOrigins
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  const local = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  own = options.publicOrigin ? [...new Set([...local, options.publicOrigin])] : local;

  return {
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        closeUpgrades();
        server.close(() => resolve());
        server.closeAllConnections();
      })
  };
}
