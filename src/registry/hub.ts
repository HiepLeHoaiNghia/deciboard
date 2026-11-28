import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

import { renderBoards, renderPage, waitingOf } from './hub-page';
import type { Registry } from './registry';

export interface HubOptions {
  registry: Registry;
  /** 0 picks a free port. */
  port?: number;
  /** Called once with the title of a board that registers, waiting, after the hub started. Absent: no notification at all. */
  notify?: (title: string) => void;
  pollMs?: number;
}

export interface Hub {
  url: string;
  port: number;
  close: () => Promise<void>;
}

const reply = (res: ServerResponse, status: number, type: string, body: string): void => {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(body);
};

/** Lists the running boards; it reads the registry and links to the boards, it never proxies one. Answers only to 127.0.0.1 and localhost. */
export async function startHub({ registry, port = 0, notify, pollMs = 1_000 }: HubOptions): Promise<Hub> {
  let allowed: string[] = [];
  const sockets = new Set<Socket>();
  const server = createServer((req, res) => {
    if (!allowed.includes(req.headers.host ?? '')) {
      return reply(res, 403, 'text/plain', 'This hub answers only to 127.0.0.1 and localhost.');
    }
    const path = new URL(req.url ?? '/', 'http://hub').pathname;
    const views = registry.list();
    if (req.method !== 'GET') return reply(res, 405, 'text/plain', 'GET only.');
    if (path === '/') return reply(res, 200, 'text/html; charset=utf-8', renderPage(views, Date.now()));
    if (path === '/fragment') return reply(res, 200, 'text/html; charset=utf-8', renderBoards(views, Date.now()));
    if (path === '/api/boards') return reply(res, 200, 'application/json', JSON.stringify({ waiting: waitingOf(views), boards: views }));
    reply(res, 404, 'text/plain', 'No such page.');
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) =>
      reject(error.code === 'EADDRINUSE' ? new Error(`Port ${port} is in use. Pick another with --port.`) : error)
    );
    server.listen(port, '127.0.0.1', resolve);
  });
  const bound = (server.address() as AddressInfo).port;
  allowed = [`127.0.0.1:${bound}`, `localhost:${bound}`];
  try {
    registry.writeHub({ pid: process.pid, port: bound });
  } catch {
    // boards will not print the hub address; the hub itself works
  }

  const seen = new Set(registry.list().map((view) => view.id));
  const timer = notify
    ? setInterval(() => {
        for (const view of registry.list()) {
          if (seen.has(view.id)) continue;
          seen.add(view.id);
          if (view.status === 'waiting') notify(view.title);
        }
      }, pollMs)
    : undefined;

  return {
    url: `http://127.0.0.1:${bound}/`,
    port: bound,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(timer);
        try {
          registry.clearHub();
        } catch {
          // nothing was written
        }
        sockets.forEach((socket) => socket.destroy());
        server.close(() => resolve());
      })
  };
}
