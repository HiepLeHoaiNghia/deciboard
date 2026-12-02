/** Names of the cookies each target has set through the proxy (by target address: one proxy, one target). */
const seen = new WeakMap<URL, Set<string>>();

const isLoopback = (hostname: string): boolean => /^(localhost|127(\.\d+){3}|\[?::1\]?)$/i.test(hostname) || hostname.toLowerCase().endsWith('.localhost');

/** The name of a `Set-Cookie` line (`sid=abc; Path=/` is `sid`). */
const nameOf = (line: string): string => line.split('=')[0].trim();

/** Remembers the cookies a target set, so the browser may send them back to it. */
export function rememberCookies(target: URL, setCookie: string[] | undefined): void {
  if (!setCookie || isLoopback(target.hostname)) return;
  const names = seen.get(target) ?? new Set<string>();
  setCookie.forEach((line) => names.add(nameOf(line)));
  seen.set(target, names);
}

/**
 * The browser's `Cookie` header as the target may get it. Cookies are not kept apart by port, so the browser sends the proxy every
 * cookie of `127.0.0.1`: those of other local services too. A target on this machine gets them all (it is one of those services); a
 * target on another machine gets only the cookies it set itself through the proxy, plus the ones the person gave with `--cookie` or
 * `--inject-cookie` (added elsewhere; injected cookie names are never recorded in this jar and any browser cookie sharing an
 * injected name is stripped so another local service's cookie cannot leak). `undefined` means no header.
 */
export function cookiesFor(target: URL, browserCookie: string | undefined): string | undefined {
  if (browserCookie === undefined || isLoopback(target.hostname)) return browserCookie;
  const names = seen.get(target);
  const kept = browserCookie
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => pair !== '' && names?.has(nameOf(pair)));
  return kept.length > 0 ? kept.join('; ') : undefined;
}
