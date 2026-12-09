// plan: projects/deciboard/plans/share-link (P3). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import type { IncomingMessage, ServerResponse } from 'node:http';

import { z } from 'zod';

import { type ShareAccess, type ShareExpiry, type ShareRecord, type ShareStore, shareState } from '../share/share-store';

import { json, readBody } from './http-util';
import type { ShareRequest, ShareRequests } from './share-requests';
import type { TunnelHealth } from './tunnel-health';

const settingsSchema = z.object({
  access: z.enum(['answer', 'view']).optional(),
  expiry: z.discriminatedUnion('kind', [z.object({ kind: z.literal('never') }), z.object({ kind: z.literal('submit') }), z.object({ kind: z.literal('days'), days: z.number().int().min(1).max(365) })]).optional()
});
const requestSchema = settingsSchema.extend({ note: z.string().max(300).optional() });

/** The tunnel the person set up with `deciboard tunnel setup`: what the board should be started with to use it. */
export type ShareHint = { hostname: string; port: number };

export type ShareRoutesDeps = {
  store: ShareStore;
  requests: ShareRequests;
  roundId: string;
  /** The public origin the links are made on; absent when the board is not shared. */
  publicOrigin?: string;
  /** Why links cannot be made here, when they cannot. */
  unavailable?: string;
  /** The same, as a code the board turns into words of its own, with the tunnel the person already set up, if any. */
  why?: { code: 'no-store' | 'no-public-url' | 'two-tunnels'; hint: ShareHint | null };
  /** What the board last saw when it asked its own public address (absent when it does not ask). */
  health?: () => TunnelHealth;
};

const view = (record: ShareRecord) => ({
  id: record.id,
  access: record.access,
  expiry: record.expiry,
  createdAt: record.createdAt,
  opened: record.opened,
  lastOpenedAt: record.lastOpenedAt ?? null,
  state: shareState(record)
});
const viewRequest = (request: ShareRequest) => ({ id: request.id, access: request.access, expiry: request.expiry, note: request.note, at: request.at, state: request.state, url: request.url ?? null });

/**
 * What the person at this machine does with the links of this round, and what an agent asks for. The caller has already made sure the
 * request is the person's own (a local `Host`, nothing forwarded, no foreign `Origin`).
 */
export function createShareRoutes(deps: ShareRoutesDeps) {
  const { store, requests, roundId, publicOrigin } = deps;
  const linkOf = (token: string) => `${publicOrigin}/s/${token}`;
  const parse = async <T extends z.ZodTypeAny>(req: IncomingMessage, schema: T): Promise<z.infer<T> | { problem: string }> => {
    try {
      const text = await readBody(req);
      const parsed = schema.safeParse(text.trim() === '' ? {} : JSON.parse(text));
      return parsed.success ? parsed.data : { problem: `Not a valid body: ${parsed.error.issues[0]?.message ?? 'unknown'}.` };
    } catch {
      return { problem: 'The body is not JSON.' };
    }
  };
  const mine = (id: string) => store.list(roundId).find((record) => record.id === id);
  const mint = (settings: { access?: ShareAccess; expiry?: ShareExpiry }) => {
    const { record, token } = store.create({ roundId, ...settings });
    return { id: record.id, token, url: linkOf(token) };
  };

  /** Answers the request and returns true when the path is one of ours. */
  return async function handle(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    const method = req.method ?? 'GET';
    const [area, id, action] = path.split('/').filter(Boolean);
    if (area !== 'shares' && area !== 'share-requests') return false;
    const send = (status: number, body: unknown): true => {
      json(res, status, body);
      return true;
    };
    const refuse = () => send(409, { error: deps.unavailable ?? 'Share links are not available on this board.' });
    const missing = () => send(404, { error: 'No such link or request on this board.' });

    if (area === 'shares') {
      if (!id && method === 'GET') {
        return send(200, {
          available: !deps.unavailable,
          reason: deps.unavailable ?? null,
          code: deps.why?.code ?? 'ok',
          hint: deps.why?.hint ?? null,
          publicUrl: publicOrigin ?? null,
          health: deps.health?.() ?? null,
          shares: store.list(roundId).filter((record) => shareState(record) === 'active').map(view),
          requests: requests.pending().map(viewRequest)
        });
      }
      if (deps.unavailable) return refuse();
      if (!id && method === 'POST') {
        const body = await parse(req, settingsSchema);
        return 'problem' in body ? send(400, { error: body.problem }) : send(201, mint(body));
      }
      if (id && !mine(id)) return missing();
      if (id && !action && method === 'POST') {
        const body = await parse(req, settingsSchema);
        if ('problem' in body) return send(400, { error: body.problem });
        const record = store.configure(id, body);
        return record ? send(200, view(record)) : missing();
      }
      if (id && action === 'revoke' && method === 'POST') return send(200, { revoked: store.revoke(id) });
      if (id && action === 'regenerate' && method === 'POST') {
        const created = store.regenerate(id);
        return created ? send(200, { id: created.record.id, token: created.token, url: linkOf(created.token) }) : missing();
      }
      return false;
    }

    if (!id && method === 'POST') {
      if (deps.unavailable) return refuse();
      const body = await parse(req, requestSchema);
      if ('problem' in body) return send(400, { error: body.problem });
      return send(202, viewRequest(requests.add({ access: body.access ?? 'view', expiry: body.expiry ?? { kind: 'days', days: 7 }, note: body.note ?? '' })));
    }
    const request = id ? requests.get(id) : undefined;
    if (!request) return missing();
    if (!action && method === 'GET') return send(200, viewRequest(request));
    if (action === 'deny' && method === 'POST') {
      requests.settle(request.id, 'denied');
      return send(200, viewRequest(request));
    }
    if (action === 'allow' && method === 'POST') {
      if (deps.unavailable) return refuse();
      if (request.state !== 'pending') return send(409, { error: 'This request was already answered.' });
      const made = mint({ access: request.access, expiry: request.expiry });
      requests.settle(request.id, 'allowed', { url: made.url, shareId: made.id });
      return send(200, { ...viewRequest(request), shareId: made.id, token: made.token });
    }
    return false;
  };
}
