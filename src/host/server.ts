import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join, resolve } from 'node:path';

import { z } from 'zod';

import type { History } from '../history/history';
import { newBoardId, type Registry } from '../registry/registry';

import { answersPathOf, readAnswersFile, writeAnswersFile } from './answers-io';
import { registerBoard, type Registration } from './board-registration';
import { keepDecision } from './history-hook';
import { escape, json, NO_FRAMING, readBody, reply } from './http-util';
import { mergeUpstreamHeaders } from './proxy';
import { type ProxyServer, startProxyServer } from './proxy-server';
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
  /** `true` (default): the target is proxied on an origin of its own and the page script is injected. `false`: the frame shows the URL itself. */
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
  injectCookies?: string[]; // emitted as Set-Cookie on proxied HTML responses (--inject-cookie) and forwarded upstream; never stored or logged
};

export type Host = {
  url: string;
  /** What `GET /__rb/identity` answers: a stop signals a process only if its port answers with the id the registry holds. */
  id: string;
  port: number;
  /** Where the page under review is served (inject mode): another origin than the board's, so that page cannot reach the board. */
  proxyUrl?: string;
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
  const pageScript = async (): Promise<string | Buffer> => (options.assets.pageScript ? readFile(options.assets.pageScript).catch(() => STUB) : STUB);
  let proxy: ProxyServer | undefined;
  let allowed: string[] = [];
  let writing: Promise<unknown> = Promise.resolve();
  const id = newBoardId();
  let registration: Registration | undefined;
  const probe = createProbe();
  const watchHeaders = mergeUpstreamHeaders(options.targetHeaders, options.injectCookies);
  const feed = options.watch && target ? createWatchFeed({ url: target.href, intervalMs: options.watchEveryMs, headers: watchHeaders }) : null;

  const config = {
    round: round.id,
    title: round.title,
    mode: target ? (inject ? 'inject' : 'frame') : 'standalone',
    frame: target && !inject ? target.href : '',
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
    return path === '/'
      ? reply(res, 302, 'text/plain', '', { location: `${ROOT}/` })
      : reply(res, 404, 'text/plain', !target ? `Standalone mode: Deciboard serves ${ROOT}/.` : inject ? 'The page under review is served on its own address: open it from the board.' : 'Runs with --no-inject.');
  });

  if (target && inject) {
    proxy = await startProxyServer({ target, scriptPath: SCRIPT, script: pageScript, targetHeaders: options.targetHeaders, injectCookies: options.injectCookies, boardOrigins: () => allowed });
    config.frame = `${proxy.origin}${target.pathname}${target.search}${target.hash}`;
  }
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', (error: NodeJS.ErrnoException) =>
        reject(error.code === 'EADDRINUSE' ? new Error(`Port ${options.port} is in use. Pick another with --port.`) : error)
      );
      server.listen(options.port ?? 0, '127.0.0.1', resolve);
    });
  } catch (error) {
    await proxy?.close();
    throw error;
  }
  const { port } = server.address() as AddressInfo;
  allowed = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];

  const url = `http://127.0.0.1:${port}${ROOT}/`;
  registration = options.registry ? registerBoard({ registry: options.registry, id, round, roundPath: options.roundPath, port, url }) : undefined;
  return {
    id,
    url,
    port,
    proxyUrl: proxy?.origin,
    title: round.title,
    answersPath,
    notes,
    probe: probe.get,
    close: async () => {
      feed?.close();
      registration?.close();
      await Promise.all([
        proxy?.close(),
        new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        })
      ]);
    }
  };
}
