import type { OutgoingHttpHeaders } from 'node:http';

import type { TargetHeaders } from '../cli/target-headers';

export const splitCookiePairs = (header: string): string[] =>
  header
    .split(';')
    .map((pair) => pair.trim())
    .filter(Boolean);

export const cookieNameOf = (pair: string): string => {
  const eq = pair.indexOf('=');
  return (eq < 0 ? pair : pair.slice(0, eq)).trim();
};

export const injectedNamesOf = (injectCookies: readonly string[] | undefined): ReadonlySet<string> =>
  new Set((injectCookies ?? []).map(cookieNameOf).filter(Boolean));

/** Drops any cookie pair whose name appears in `dropNames`. Returns `undefined` if nothing remains. */
export function stripCookieNames(cookieHeader: string | undefined, dropNames: ReadonlySet<string>): string | undefined {
  if (cookieHeader === undefined || dropNames.size === 0) return cookieHeader;
  const kept = splitCookiePairs(cookieHeader).filter((pair) => !dropNames.has(cookieNameOf(pair)));
  return kept.length > 0 ? kept.join('; ') : undefined;
}

/** Joins normalized `given` cookie pairs ahead of `browser`, omitting exact duplicate pairs already in `given`. */
export function joinCookieHeaders(given: string, browser: string): string {
  const givenPairs = splitCookiePairs(given);
  const seenPairs = new Set(givenPairs);
  const rest = splitCookiePairs(browser).filter((pair) => !seenPairs.has(pair));
  return [...givenPairs, ...rest].join('; ');
}

/**
 * Merges opt-in `injectCookies` into upstream headers without mutating `targetHeaders` or emitting Set-Cookie for `--cookie`.
 * When both `--cookie` and `--inject-cookie` define the same name, `--inject-cookie` wins so upstream matches the browser cookie.
 */
export function mergeUpstreamHeaders(
  targetHeaders: TargetHeaders | undefined,
  injectCookies: readonly string[] | undefined
): TargetHeaders | undefined {
  if (!injectCookies || injectCookies.length === 0) return targetHeaders;
  const injectedNames = injectedNamesOf(injectCookies);
  const keptExisting = targetHeaders?.cookie
    ? splitCookiePairs(targetHeaders.cookie).filter((pair) => !injectedNames.has(cookieNameOf(pair)))
    : [];
  return {
    ...targetHeaders,
    cookie: [...keptExisting, ...injectCookies].join('; ')
  };
}

export const setCookieLinesOf = (injectCookies: readonly string[]): string[] =>
  injectCookies.map((pair) => `${pair}; Path=/; SameSite=Lax`);

export function appendSetCookies(existing: OutgoingHttpHeaders['set-cookie'], extra: readonly string[]): string[] {
  const current = existing === undefined ? [] : Array.isArray(existing) ? existing.map(String) : [String(existing)];
  return [...current, ...extra];
}
