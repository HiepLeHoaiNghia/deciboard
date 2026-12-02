import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

import { isForeign, reply } from './http-util';
import { mergeUpstreamHeaders, proxyRequest, proxyUpgrade } from './proxy';

export type ProxyServer = { origin: string; close: () => Promise<void> };

type Options = {
  target: URL;
  /** The path of the page script (the proxy serves it, since the page asks for it on its own origin) and what it answers. */
  scriptPath: string;
  script: () => Promise<string | Buffer>;
  targetHeaders?: Record<string, string>;
  injectCookies?: string[];
  /** The origins of the board: the only page allowed to frame what the proxy serves. */
  boardOrigins: () => string[];
};

/**
 * The page under review is served from an origin of its own (another port of 127.0.0.1), not from the board's. Two origins are what
 * keeps a script of that page (or of anything it loads) from reading the board, calling its answers endpoint or reaching into
 * `window.parent`: the browser refuses all three across origins, so nothing in the page under review can answer for the person.
 */
export async function startProxyServer(options: Options): Promise<ProxyServer> {
  const sockets = new Set<Socket>();
  let own: string[] = [];
  const hostOk = (req: IncomingMessage) => own.some((origin) => origin === `http://${req.headers.host}`);

  const upgradeHeaders = mergeUpstreamHeaders(options.targetHeaders, options.injectCookies);

  const server = createServer((req, res) => {
    if (!hostOk(req)) {
      return reply(res, 403, 'text/plain', 'This host answers only to 127.0.0.1 and localhost.');
    }
    if (req.method === 'GET' && new URL(req.url ?? '/', 'http://host').pathname === options.scriptPath) {
      return void options.script().then((body) => reply(res, 200, 'text/javascript; charset=utf-8', body));
    }
    const parents = options.boardOrigins();
    if (isForeign(req.headers, own, parents)) {
      return reply(res, 403, 'text/plain', 'A page of another site may not use this proxy.');
    }
    proxyRequest(req, res, options.target, options.scriptPath, options.targetHeaders, parents.join(' '), options.injectCookies);
  });

  server.on('upgrade', (req, socket: Socket, head) => {
    if (!hostOk(req) || isForeign(req.headers, own, options.boardOrigins())) {
      return void socket.destroy();
    }
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    proxyUpgrade(req, socket, head, options.target, upgradeHeaders);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  own = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];

  return {
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        sockets.forEach((socket) => socket.destroy());
        server.close(() => resolve());
        server.closeAllConnections();
      })
  };
}
