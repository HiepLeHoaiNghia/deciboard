// plan: projects/deciboard/plans/share-link (P3). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import { randomBytes } from 'node:crypto';

import type { ShareAccess, ShareExpiry } from '../share/share-store';

export type ShareRequestState = 'pending' | 'allowed' | 'denied';

export interface ShareRequest {
  id: string;
  access: ShareAccess;
  expiry: ShareExpiry;
  /** Why the agent wants it, as the agent wrote it: shown to the person as data. */
  note: string;
  at: number;
  state: ShareRequestState;
  /** The link, once the person allowed it. */
  url?: string;
  shareId?: string;
}

/**
 * What an agent asked for and the person has not decided yet. In memory only: a request does not outlive the board, and the agent that
 * asked is waiting for the answer in the same run.
 */
export interface ShareRequests {
  add: (input: { access: ShareAccess; expiry: ShareExpiry; note: string }) => ShareRequest;
  get: (id: string) => ShareRequest | undefined;
  pending: () => ShareRequest[];
  settle: (id: string, state: 'allowed' | 'denied', result?: { url: string; shareId: string }) => ShareRequest | undefined;
}

export function createShareRequests(now: () => number = Date.now): ShareRequests {
  const all = new Map<string, ShareRequest>();
  return {
    add: (input) => {
      const request: ShareRequest = { id: randomBytes(6).toString('hex'), ...input, at: now(), state: 'pending' };
      all.set(request.id, request);
      return request;
    },
    get: (id) => all.get(id),
    pending: () => [...all.values()].filter((request) => request.state === 'pending'),
    settle: (id, state, result) => {
      const request = all.get(id);
      if (!request || request.state !== 'pending') return undefined;
      Object.assign(request, { state }, result ?? {});
      return request;
    }
  };
}
