import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { basename, join, resolve } from 'node:path';

import { z } from 'zod';

import type { History } from '../history/history';
import { newBoardId, type Registry } from '../registry/registry';

import { answersPathOf, readAnswersFile, writeAnswersFile } from './answers-io';
import { registerBoard, type Registration } from './board-registration';
import { keepDecision } from './history-hook';
import { escape, isForeign, json, NO_FRAMING, readBody, reply } from './http-util';
import { proxyRequest, proxyUpgrade } from './proxy';
import { loadRound } from './round-file';
import { fileForSave, settleRevisions } from './revisions';
import { bodySchema } from './save-body';
import { fillMeta } from './round-meta';
import { createWatchFeed } from './watch-feed';
import { createProbe, type HostProbe } from './probe';

export { RoundRefused } from './round-file';

export type HostOptions = {
  roundPath: string;
  /** The page under review, or undefined in standalone full-canvas mode. */
  target?: string;
  port?: number; // 0 picks a free port
  /** `true` (default): the target is proxied under the host's origin and the page script is injected. `false`: the frame shows the URL itself. */
  inject?: boolean;
  /** The built board (`board.js`, `board.css`) and the page script (`null` while it is not built). */
  assets: { boardDir: string; pageScript: string | null };
  now?: () => string;
  /** `--watch`: the host polls the target and tells the board to reload the frame when the page changes. Off by default. */
  watch?: boolean;
  /** How often the target is polled, in ms (default 1000). A seam for tests: the command does not offer it. */
  watchEveryMs?: number;
  /** Where this board is written down for `deciboard hub`, `ps` and `stop`; absent: nowhere. */
  registry?: Registry;
  /** Where `meta.repo` and `meta.branch` are read from (git); the working directory of the process when absent. A seam for tests. */
  cwd?: string;
  /** Where a decision is kept once the round is answered (see `history/`); absent: not kept. */
  history?: History;
  targetHeaders?: Record<string, string>; // added to every proxied request (--header, --cookie): a page behind a login; never stored or logged
};

export type Host = {
  url: string;
  /** What `GET /__rb/identity` answers: a stop signals a process only if its port answers with the id the registry holds. */
  id: string;
  port: number;
  title: string;
  answersPath: string;
  notes: string[];
  /** What the board last said about the selectors of the round on the page (`null` when it said nothing): `ask` hands it to the agent. */
  probe: HostProbe;
  close: () => Promise<void>;
};

const ROOT = '/__rb';
const SCRIPT = `${ROOT}/review-board-page.js`;
const TYPES: Record<string, string> = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };

const STUB = `console.warn('review-board: the page script is not built yet, so Show me and the live effects do nothing on this page. Run: pnpm nx run review-board:build-page');\n`;

/** Loads and validates the round (a `RoundRefused` lists what to fix), then serves the board on 127.0.0.1. */
export async function startHost(options: HostOptions): Promise<Host> {
  const now = options.now ?? (() => new Date().toISOString());
  const round = await fillMeta(await loadRound(options.roundPath), options.cwd ?? process.cwd(), now());
  const target = options.target ? new URL(options.target) : null;
  if (target && target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new Error(`The target must be an http or https address, not ${target.protocol}`);
  }
  const inject = options.inject ?? true;
  const answersPath = answersPathOf(options.roundPath);
  await settleRevisions(round, answersPath, now());
  const scriptReady = options.assets.pageScript !== null;
  const notes = scriptReady ? [] : ['The page script (review-board-page.js) is not built.'];
  const sockets = new Set<Socket>();
  let allowed: string[] = [];
  let writing: Promise<unknown> = Promise.resolve();
  const id = newBoardId();
  let registration: Registration | undefined;
  const probe = createProbe();
  const feed = options.watch && target ? createWatchFeed({ url: target.href, intervalMs: options.watchEveryMs, headers: options.targetHeaders }) : null;

  const config = {
    round: round.id,
    title: round.title,
    mode: target ? (inject ? 'inject' : 'frame') : 'standalone',
    frame: target ? (inject ? `${target.pathname}${target.search}${target.hash}` : target.href) : '',
    target: target ? target.href : '',
    answersFile: basename(answersPath),
    roundPath: resolve(options.roundPath),
    answersPath: resolve(answersPath),
    pageScript: target ? (inject && scriptReady) : false,
    watch: feed !== null
  };
  const page =
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>Review board · ${escape(round.title)}</title><link rel="stylesheet" href="${ROOT}/board.css"></head>` +
    `<body><div id="rb-app"></div><script type="module" src="${ROOT}/board.js"></script></body></html>`;

  const asset = async (res: ServerResponse, name: string) => {
    try {
      reply(res, 200, TYPES[name.split('.').pop() ?? ''], await readFile(join(options.assets.boardDir, name)));
    } catch {
      reply(res, 404, 'text/plain', `${name} is not built. Run: pnpm nx run review-board:build`);
    }
  };

  const save = async (req: IncomingMessage, res: ServerResponse) => {
    if (!/^application\/json/i.test(req.headers['content-type'] ?? '')) {
      return json(res, 415, { error: 'Send the answers as application/json.' });
    }
    let parsed: z.infer<typeof bodySchema>;
    try {
      parsed = bodySchema.parse(JSON.parse(await readBody(req)));
    } catch (error) {
      return json(res, error instanceof Error && error.message === 'too large' ? 413 : 400, {
        error: 'The body must be {"answers": {"<item id>": {"answer": "<value>", "note": "…", "timestamp": "…"}}}.'
      });
    }
    const written = writing.then(async () => {
      const saved = await fileForSave(round, answersPath, parsed, now());
      await writeAnswersFile(answersPath, saved);
      return saved;
    });
    writing = written.catch(() => undefined);
    try {
      const file = await written;
      registration?.update(file);
      keepDecision(options.history, round, options.roundPath, file, now());
      json(res, 200, file);
    } catch (error) {
      json(res, 500, {
        error: `Cannot write ${answersPath}: ${error instanceof Error ? error.message : String(error)}`
      });
    }
  };

  const board = async (req: IncomingMessage, res: ServerResponse, path: string) => {
    const method = req.method ?? 'GET';
    if (path === `${ROOT}/` && method === 'GET') {
      return reply(res, 200, 'text/html; charset=utf-8', page);
    }
    if (method === 'GET' && (path === `${ROOT}/board.js` || path === `${ROOT}/board.css`)) {
      return asset(res, path.slice(ROOT.length + 1));
    }
    if (path === SCRIPT && method === 'GET') {
      const script = options.assets.pageScript;
      return reply(res, 200, TYPES['js'], script ? await readFile(script).catch(() => STUB) : STUB);
    }
    if (path === `${ROOT}/config` && method === 'GET') {
      return json(res, 200, config);
    }
    if (path === `${ROOT}/round` && method === 'GET') {
      return json(res, 200, round);
    }
    if (path === `${ROOT}/identity` && method === 'GET') {
      return json(res, 200, { id });
    }
    if (path === `${ROOT}/watch` && method === 'GET' && feed) {
      return feed.join(res);
    }
    if (path === `${ROOT}/answers` && method === 'GET') {
      return json(res, 200, await readAnswersFile(answersPath, round));
    }
    if (method === 'POST' && (path === `${ROOT}/answers` || path === `${ROOT}/probe`)) {
      const { origin } = req.headers;
      return origin && !allowed.includes(origin) ? json(res, 403, { error: 'Foreign origin.' }) : path.endsWith('/probe') ? probe.accept(req, res) : save(req, res);
    }
    json(res, 404, { error: `No such path under ${ROOT}/.` });
  };

  const server = createServer((req, res) => {
    if (!allowed.some((origin) => origin === `http://${req.headers.host}`)) {
      return reply(res, 403, 'text/plain', 'This host answers only to 127.0.0.1 and localhost.');
    }
    const path = new URL(req.url ?? '/', 'http://host').pathname;
    if (path === ROOT) {
      return reply(res, 301, 'text/plain', '', { location: `${ROOT}/` });
    }
    if (path.startsWith(`${ROOT}/`)) {
      Object.entries(NO_FRAMING).forEach(([name, value]) => res.setHeader(name, value));
      return void board(req, res, path).catch((error: Error) => json(res, 500, { error: error.message }));
    }
    if (!target) {
      return path === '/'
        ? reply(res, 302, 'text/plain', '', { location: `${ROOT}/` })
        : reply(res, 404, 'text/plain', `Standalone mode: Deciboard serves ${ROOT}/.`);
    }
    if (!inject) {
      return reply(res, 404, 'text/plain', `Runs with --no-inject.`);
    }
    if (isForeign(req.headers, allowed)) {
      return reply(res, 403, 'text/plain', 'A page of another site may not use this proxy.');
    }
    proxyRequest(req, res, target, SCRIPT, options.targetHeaders);
  });

  server.on('upgrade', (req, socket: Socket, head) => {
    const hostOk = allowed.some((origin) => origin === `http://${req.headers.host}`) && !isForeign(req.headers, allowed);
    if (!target || !inject || !hostOk || (req.url ?? '').startsWith(ROOT)) {
      return void socket.destroy();
    }
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    proxyUpgrade(req, socket, head, target, options.targetHeaders);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) =>
      reject(
        error.code === 'EADDRINUSE' ? new Error(`Port ${options.port} is in use. Pick another with --port.`) : error
      )
    );
    server.listen(options.port ?? 0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  allowed = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];

  const url = `http://127.0.0.1:${port}${ROOT}/`;
  registration = options.registry ? registerBoard({ registry: options.registry, id, round, roundPath: options.roundPath, port, url }) : undefined;
  return {
    id,
    url,
    port,
    title: round.title,
    answersPath,
    notes,
    probe: probe.get,
    close: () =>
      new Promise<void>((resolve) => {
        feed?.close();
        registration?.close();
        sockets.forEach((socket) => socket.destroy());
        server.close(() => resolve());
        server.closeAllConnections();
      })
  };
}
