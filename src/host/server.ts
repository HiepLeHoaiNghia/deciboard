// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join, resolve } from 'node:path';

import type { History } from '../history/history';
import { newBoardId, type Registry } from '../registry/registry';

import { boardConfig } from './board-config';
import { answersPathOf, readAnswersFile } from './answers-io';
import { serveAsset } from './board-assets';
import { boardHtml, createAnswersSaver } from './board-page';
import { createFileShare } from './file-share';
import { registerBoard, type Registration } from './board-registration';
import { hostAllowed, isForeign, json, NO_FRAMING, pathnameOf, reply } from './http-util';
import { createProbe, type HostProbe } from './probe';
import { mergeUpstreamHeaders, proxyRequest } from './proxy';
import { attachProxyUpgrades, type ProxyServer, startProxyServer } from './proxy-server';
import { resolvePublicOrigins, tunnelWarnings } from './public-origins';
import { stripShareCookie } from './share-gate';
import { type Asker, createShareHost, type ShareHint } from './share-host';
import type { ShareRecord, ShareStore } from '../share/share-store';
import { settleRevisions } from './revisions';
import { loadRound } from './round-file';
import { fillMeta } from './round-meta';
import { serveShot } from './shots'; // plan-exempt — issue 39. living-docs-exempt — docs/page-device.md
import { createWatchFeed } from './watch-feed';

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
  /** Optional public origin (`--public-url`) when exposing this local board behind a tunnel or reverse proxy. */
  publicUrl?: string;
  /** Optional second public origin (`--public-frame-url`) for the proxied frame, preserving two-origin isolation across two tunnels. */
  publicFrameUrl?: string;
  shares?: ShareStore; shareHint?: ShareHint; askOutside?: Asker; shareHealthEveryMs?: number; // the links people open this board with from outside (without it, none); the tunnel already set up, named in the reminder; how, and how often, the public address is asked from outside (seams for tests)
};

export type Host = {
  url: string;
  /** What `GET /__rb/identity` answers: a stop signals a process only if its port answers with the id the registry holds. */
  id: string;
  port: number;
  /** Where the page under review is served (inject mode): another origin than the board's, so that page cannot reach the board. */
  proxyUrl?: string;
  /** The public board address (`<origin>/__rb/`) when `--public-url` is configured. */
  publicUrl?: string;
  /** The public frame origin when `--public-frame-url` is configured (dual-tunnel mode). */
  publicFrameUrl?: string;
  title: string;
  answersPath: string;
  notes: string[];
  /** What the board last said about the selectors of the round on the page (`null` when it said nothing): `ask` hands it to the agent. */
  probe: HostProbe;
  close: () => Promise<void>;
};

const ROOT = '/__rb';
const SCRIPT = `${ROOT}/review-board-page.js`;

const STUB = `console.warn('review-board: the page script is not built yet, so Show me and the live effects do nothing on this page. Run: pnpm run build:page');\n`;

/** Loads and validates the round (a `RoundRefused` lists what to fix), then serves the board on 127.0.0.1. */
export async function startHost(options: HostOptions): Promise<Host> {
  const now = options.now ?? (() => new Date().toISOString());
  const round = await fillMeta(await loadRound(options.roundPath), options.cwd ?? process.cwd(), now());
  const target = options.target ? new URL(options.target) : null;
  if (target && target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new Error(`The target must be an http or https address, not ${target.protocol}`);
  }
  const inject = options.inject ?? true;
  const checkedOrigins = resolvePublicOrigins(
    { publicUrl: options.publicUrl, publicFrameUrl: options.publicFrameUrl },
    { target: Boolean(target), inject },
    { publicUrl: 'publicUrl', publicFrameUrl: 'publicFrameUrl', target: 'target', noInject: 'inject: false' }
  );
  if ('problem' in checkedOrigins) {
    throw new Error(checkedOrigins.problem);
  }
  const { publicOrigin, publicFrameOrigin } = checkedOrigins.origins;
  const singleOrigin = Boolean(target && inject && publicOrigin && !publicFrameOrigin);

  const answersPath = answersPathOf(options.roundPath);
  const share = createShareHost({ shares: options.shares, round, answersPath, publicOrigin, publicFrameOrigin, localAllowed: () => localAllowed, root: ROOT, hint: options.shareHint, askOutside: options.askOutside, healthEveryMs: options.shareHealthEveryMs });
  await settleRevisions(round, answersPath, now());
  const scriptReady = options.assets.pageScript !== null;
  const notes = [
    ...(scriptReady ? [] : ['The page script (review-board-page.js) is not built.']),
    ...tunnelWarnings(checkedOrigins.origins, { target: target ?? undefined, inject })
  ];
  const pageScript = async (): Promise<string | Buffer> => (options.assets.pageScript ? readFile(options.assets.pageScript).catch(() => STUB) : STUB);
  let proxy: ProxyServer | undefined;
  let closeUpgrades: (() => void) | undefined;
  let localAllowed: string[] = [];
  let allowed: string[] = [];
  const id = newBoardId();
  let registration: Registration | undefined;
  const probe = createProbe();
  const watchHeaders = mergeUpstreamHeaders(options.targetHeaders, options.injectCookies);
  const feed = options.watch && target ? createWatchFeed({ url: target.href, intervalMs: options.watchEveryMs, headers: watchHeaders }) : null;
  const targetSuffix = target ? `${target.pathname}${target.search}${target.hash}` : '';

  const config = boardConfig({ round, target, inject, singleOrigin, targetSuffix, roundPath: options.roundPath, answersPath, scriptReady, watch: feed !== null, share: share.config });
  const page = boardHtml(round.title, ROOT);
  const save = createAnswersSaver({ round, roundPath: options.roundPath, answersPath, now, history: options.history, registration: () => registration });
  const fileShare = createFileShare({ round, roundPath: options.roundPath, answersPath, boardDir: options.assets.boardDir, root: ROOT, now, history: options.history, registration: () => registration });

  const board = async (req: IncomingMessage, res: ServerResponse, path: string, visitor?: ShareRecord) => {
    const method = req.method ?? 'GET';
    if (path === `${ROOT}/` && method === 'GET') return reply(res, 200, 'text/html; charset=utf-8', page);
    if (method === 'GET' && (path === `${ROOT}/board.js` || path === `${ROOT}/board.css`)) return serveAsset(res, options.assets.boardDir, path.slice(ROOT.length + 1));
    if (path === `${ROOT}/config` && method === 'GET') {
      if (visitor) return json(res, 200, { ...config, roundPath: '', answersPath: '', share: undefined });
      if (proxy && publicOrigin && publicFrameOrigin) {
        const viaPublic = hostAllowed(req.headers.host, [publicOrigin]) && !hostAllowed(req.headers.host, localAllowed);
        return json(res, 200, { ...config, frame: `${viaPublic ? publicFrameOrigin : proxy.origin}${targetSuffix}` });
      }
      return json(res, 200, config);
    }
    if (method === 'GET' && path.startsWith(`${ROOT}/shots/`)) return serveShot(res, options.roundPath, path.slice(`${ROOT}/shots/`.length));
    if (path === `${ROOT}/round` && method === 'GET') return json(res, 200, round);
    if (path === `${ROOT}/identity` && method === 'GET') return json(res, 200, { id });
    if (path === `${ROOT}/watch` && method === 'GET' && feed) return feed.join(res);
    if (path === `${ROOT}/answers` && method === 'GET') return json(res, 200, await readAnswersFile(answersPath, round));
    if (await fileShare(req, res, path, visitor, allowed)) return;
    if (await share.manage(req, res, path, visitor, allowed)) return;
    if (method === 'POST' && (path === `${ROOT}/answers` || path === `${ROOT}/probe`)) {
      if (isForeign(req.headers, allowed)) return json(res, 403, { error: 'Foreign origin.' });
      if (visitor?.access === 'view') return json(res, 403, { error: 'This link is view only.' });
      if (visitor?.expiry.kind === 'submit' && path.endsWith('/answers')) res.once('finish', () => void share.closeAfterSubmit(visitor));
      return path.endsWith('/probe') ? probe.accept(req, res) : save(req, res);
    }
    json(res, 404, { error: `No such path under ${ROOT}/.` });
  };

  const server = createServer((req, res) => {
    if (!hostAllowed(req.headers.host, allowed)) {
      return reply(res, 403, 'text/plain', publicOrigin ? 'This host answers only to 127.0.0.1, localhost and its public URL.' : 'This host answers only to 127.0.0.1 and localhost.');
    }
    const path = pathnameOf(req.url);
    if (path === null) return reply(res, 400, 'text/plain', 'Invalid request path.');
    if (path === ROOT) return reply(res, 301, 'text/plain', '', { location: `${ROOT}/` });
    const admitted = share.admit(req, res, path);
    if (admitted === 'sent') return;
    const { visitor } = admitted;
    if (singleOrigin && req.method === 'GET' && path === SCRIPT) return void pageScript().then((body) => reply(res, 200, 'text/javascript; charset=utf-8', body));
    if (path.startsWith(`${ROOT}/`)) {
      Object.entries(NO_FRAMING).forEach(([name, value]) => res.setHeader(name, value));
      return void board(req, res, path, visitor).catch((error: Error) => json(res, 500, { error: error.message }));
    }
    if (singleOrigin && target) {
      if (isForeign(req.headers, allowed)) return reply(res, 403, 'text/plain', 'A page of another site may not use this proxy.');
      stripShareCookie(req.headers);
      return proxyRequest(req, res, target, SCRIPT, options.targetHeaders, "'self'", options.injectCookies);
    }
    return path === '/'
      ? reply(res, 302, 'text/plain', '', { location: `${ROOT}/` })
      : reply(res, 404, 'text/plain', !target ? `Standalone mode: Deciboard serves ${ROOT}/.` : inject ? 'The page under review is served on its own address: open it from the board.' : 'Runs with --no-inject.');
  });

  if (singleOrigin && target) {
    closeUpgrades = attachProxyUpgrades(server, {
      target,
      targetHeaders: options.targetHeaders,
      injectCookies: options.injectCookies,
      own: () => allowed,
      parents: () => [],
      rejectPath: (path) => path === ROOT || path.startsWith(`${ROOT}/`),
      allow: share.allowSocket
    });
  } else if (target && inject) {
    proxy = await startProxyServer({
      target,
      scriptPath: SCRIPT,
      script: pageScript,
      targetHeaders: options.targetHeaders,
      injectCookies: options.injectCookies,
      publicOrigin: publicFrameOrigin,
      boardOrigins: () => allowed
    });
    config.frame = `${publicFrameOrigin ?? proxy.origin}${targetSuffix}`;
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
  localAllowed = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  allowed = publicOrigin ? [...new Set([...localAllowed, publicOrigin])] : localAllowed;

  const url = `http://127.0.0.1:${port}${ROOT}/`;
  registration = options.registry ? registerBoard({ registry: options.registry, id, round, roundPath: options.roundPath, port, url }) : undefined;
  share.health?.start();
  return {
    id,
    url,
    port,
    proxyUrl: proxy?.origin,
    publicUrl: publicOrigin ? `${publicOrigin}${ROOT}/` : undefined,
    publicFrameUrl: publicFrameOrigin,
    title: round.title,
    answersPath,
    notes,
    probe: probe.get,
    close: async () => {
      feed?.close();
      share.health?.stop();
      registration?.close();
      closeUpgrades?.();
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
