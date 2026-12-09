// plan: projects/deciboard/plans/share-link (P3). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Round } from '../core/round-types';
import type { ShareRecord, ShareStore } from '../share/share-store';

import { readAnswersFile } from './answers-io';
import { isForeign, json, reply } from './http-util';
import { isOwner, sessionCookie, sessionOf } from './share-gate';
import { createShareRequests } from './share-requests';
import { createShareRoutes, type ShareHint } from './share-routes';
import { type Asker, createTunnelHealth, GATE_HEADER } from './tunnel-health';

export type { Asker, ShareHint };
const CLOSED = 'This link is closed or missing. Ask the person who shared it for a new one.';

export type Admission = { visitor?: ShareRecord } | 'sent';

type Deps = {
  shares?: ShareStore;
  round: Round;
  answersPath: string;
  publicOrigin?: string;
  publicFrameOrigin?: string;
  /** The addresses that are this machine (known once the port is). */
  localAllowed: () => readonly string[];
  root: string;
  /** The tunnel the person set up, to name in the reminder. */
  hint?: ShareHint;
  /** How the public address is asked from outside (a seam for tests). */
  askOutside?: Asker;
  healthEveryMs?: number;
};

/**
 * Everything the board does about share links: whether they can be made here, who is let in at the public address, the `/s/<token>`
 * door, the routes the person manages them with, and the end of a link that lasts until Submit.
 */
export function createShareHost(deps: Deps) {
  const { shares, round, answersPath, publicOrigin, publicFrameOrigin, root } = deps;
  const why: { code: 'no-store' | 'no-public-url' | 'two-tunnels'; hint: ShareHint | null } | undefined = !shares
    ? { code: 'no-store', hint: null }
    : !publicOrigin
      ? { code: 'no-public-url', hint: deps.hint ?? null }
      : publicFrameOrigin
        ? { code: 'two-tunnels', hint: null }
        : undefined;
  const unavailable = why && { 'no-store': 'Share links are not available here.', 'no-public-url': 'Start the board with --public-url <your tunnel address> to create share links.', 'two-tunnels': 'Share links need one tunnel: drop --public-frame-url.' }[why.code];
  /** The gate in front of the public address: only a visitor with a good link gets in. */
  const active = shares !== undefined && unavailable === undefined;
  // Only an https address is asked: it is what a tunnel gives, and what a person outside can open.
  const health = active && publicOrigin?.startsWith('https://') ? createTunnelHealth({ origin: publicOrigin, ask: deps.askOutside, everyMs: deps.healthEveryMs }) : undefined;
  const routes = shares ? createShareRoutes({ store: shares, requests: createShareRequests(), roundId: round.id, publicOrigin, unavailable, why, health: health?.get }) : undefined;

  /** `/s/<token>`: a good link becomes a cookie and the board; any other says only that it is closed. */
  const redeem = (res: ServerResponse, token: string): 'sent' => {
    const checked = shares?.check(token, round.id, { touch: true });
    if (!checked?.ok) reply(res, 404, 'text/plain', CLOSED, { 'cache-control': 'no-store' });
    else {
      reply(res, 302, 'text/plain', '', {
        location: `${root}/`,
        'set-cookie': sessionCookie(token, publicOrigin?.startsWith('https:') ?? false),
        'referrer-policy': 'no-referrer',
        'cache-control': 'no-store'
      });
    }
    return 'sent';
  };

  return {
    /** What the board says about links in its config; nothing when it has no store. */
    config: shares ? { available: unavailable === undefined, reason: unavailable ?? '', code: why?.code ?? 'ok', hint: why?.hint ?? null } : undefined,
    /** Asks the public address from outside until `stop`; absent when there is nothing to ask. */
    health: health && { start: health.start, stop: health.stop, get: health.get },
    routes,
    /** Lets the person at this machine through; a visitor needs a good link, or is answered here. */
    admit(req: IncomingMessage, res: ServerResponse, path: string): Admission {
      if (!active || !shares || isOwner(req.headers, deps.localAllowed())) return {};
      if (req.method === 'GET' && path.startsWith('/s/')) return redeem(res, path.slice(3));
      const visitor = sessionOf(shares, round.id, req.headers);
      if (visitor) return { visitor };
      reply(res, 401, 'text/plain', CLOSED, { 'cache-control': 'no-store', [GATE_HEADER]: 'closed' });
      return 'sent';
    },
    /** The routes the person manages links with; a visitor or a page of another site may not. True when the path was one of them. */
    async manage(req: IncomingMessage, res: ServerResponse, path: string, visitor: ShareRecord | undefined, allowed: readonly string[]): Promise<boolean> {
      if (!routes || !(path.startsWith(`${root}/shares`) || path.startsWith(`${root}/share-requests`))) return false;
      if (visitor || (req.method !== 'GET' && isForeign(req.headers, allowed))) {
        json(res, 403, { error: 'Only the person at this machine manages share links.' });
        return true;
      }
      return routes(req, res, path.slice(root.length));
    },
    /** Whether a WebSocket of the page under review may open. */
    allowSocket: (req: IncomingMessage): boolean => !active || isOwner(req.headers, deps.localAllowed()) || (shares !== undefined && sessionOf(shares, round.id, req.headers) !== undefined),
    /** A link that ends with the Submit stops working once the round was submitted through it. */
    async closeAfterSubmit(link: ShareRecord): Promise<void> {
      const file = await readAnswersFile(answersPath, round);
      if (file.status === 'answered' || file.status === 'revision-requested') shares?.markSubmitted(link.id);
    }
  };
}
