// plan: projects/deciboard/plans/share-link (P3). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import type { IncomingHttpHeaders } from 'node:http';

import type { ShareRecord, ShareStore } from '../share/share-store';

import { hostAllowed } from './http-util';

export const SHARE_COOKIE = 'rb_share';

/** Headers a tunnel or a reverse proxy adds. A request that carries one did not come from the person at this machine. */
const FORWARDING = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'forwarded', 'via', 'cf-connecting-ip', 'cf-ray', 'cf-visitor', 'true-client-ip'];

/**
 * The person at this machine: the `Host` is a local one and nothing forwarded the request. The second test matters when a tunnel is set
 * to send `Host: 127.0.0.1` to the board: its requests then look local by `Host` alone, and would skip the link.
 */
export const isOwner = (headers: IncomingHttpHeaders, localAllowed: readonly string[]): boolean =>
  hostAllowed(headers.host, localAllowed) && FORWARDING.every((name) => headers[name] === undefined);

/** The token a visitor's cookie holds, if any. */
export function tokenOf(headers: IncomingHttpHeaders): string | undefined {
  for (const part of String(headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === SHARE_COOKIE) return part.slice(at + 1).trim() || undefined;
  }
  return undefined;
}

/** The link the visitor holds, when it still opens this round. */
export function sessionOf(store: ShareStore, roundId: string, headers: IncomingHttpHeaders): ShareRecord | undefined {
  const token = tokenOf(headers);
  if (!token) return undefined;
  const checked = store.check(token, roundId);
  return checked.ok ? checked.record : undefined;
}

/** `Set-Cookie` that keeps the link for the visitor: not readable by a script, not sent from another site, and only over https when the public address is. */
export const sessionCookie = (token: string, secure: boolean): string =>
  `${SHARE_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure ? '; Secure' : ''}`;

/** The request's cookies without ours, so the page under review never gets the link. */
export function withoutShareCookie(cookie: string | undefined): string | undefined {
  if (cookie === undefined) return undefined;
  const kept = cookie.split(';').filter((part) => part.slice(0, part.indexOf('=')).trim() !== SHARE_COOKIE);
  const text = kept.join(';').trim();
  return text === '' ? undefined : text;
}

/** Takes our cookie out of the request itself, before it is forwarded to the page under review. */
export function stripShareCookie(headers: IncomingHttpHeaders): void {
  const cookie = withoutShareCookie(headers.cookie);
  if (cookie === undefined) delete headers.cookie;
  else headers.cookie = cookie;
}
