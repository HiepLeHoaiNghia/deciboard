const COOKIE_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
/** Printable US-ASCII only (RFC 6265 §4.1.1): rejects CTLs, C1 controls (0x80-0x9f), and non-ASCII. */
const INVALID_CHAR = /[^\x20-\x7e]/;
const RESERVED_ATTR = /^(path|domain|max-age|expires|samesite|priority|partitioned)$/i;

/**
 * Normalizes and validates `--inject-cookie` / MCP `injectCookie` inputs into `"name=value"` pairs.
 * Splits each input on `;` (ignoring an empty trailing segment such as `"a=1;"`), splits each pair on the FIRST `=`
 * (preserving base64/JWT `==` padding), and lets a later cookie of the same name win while preserving first-seen order.
 * Error messages NEVER interpolate any user-supplied name or value so raw tokens pasted without `name=` cannot leak.
 */
export function injectCookiesOf(
  inputs: readonly string[],
  label = '--inject-cookie'
): { cookies: string[] } | { problem: string } {
  const byName = new Map<string, string>();
  for (const raw of inputs) {
    if (INVALID_CHAR.test(raw)) {
      return {
        problem: `${label} must contain only printable ASCII characters (no line breaks, control characters, or non-ASCII characters).`
      };
    }
    if (raw.trim() === '') {
      return { problem: `${label} needs "name=value", for example "session=<dev token>".` };
    }
    const parts = raw.split(';').map((part) => part.trim());
    if (parts.length > 1 && parts[parts.length - 1] === '') {
      parts.pop();
    }
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq < 0) {
        return { problem: `${label} needs "name=value" (missing "=").` };
      }
      const name = part.slice(0, eq).trim();
      const value = part.slice(eq + 1).trim();
      if (!COOKIE_NAME.test(name)) {
        return { problem: `${label} has an invalid cookie name: use "name=value" with an RFC 6265 token name.` };
      }
      if (RESERVED_ATTR.test(name)) {
        return {
          problem: `${label} only accepts "name=value" pairs, not Set-Cookie attributes (Path, Domain, Max-Age, Expires, SameSite, Priority, Partitioned).`
        };
      }
      if (value === '') {
        return { problem: `${label} needs a non-empty value for every "name=value" pair.` };
      }
      byName.set(name, value);
    }
  }
  return { cookies: [...byName.entries()].map(([name, value]) => `${name}=${value}`) };
}

/**
 * `--inject-cookie "name=value"` (repeatable, semicolon-separated pairs allowed), checked and normalized.
 * `undefined` when none was given. Needs `--target` and the proxy (not `--no-inject`).
 */
export function injectCookiesFromFlags(
  flags: readonly string[],
  context: { target: boolean; inject: boolean }
): { cookies: string[] | undefined } | { problem: string } {
  if (flags.length === 0) return { cookies: undefined };
  if (!context.target) return { problem: '--inject-cookie goes to the page under review: add --target <url>.' };
  if (!context.inject) return { problem: '--inject-cookie needs the proxy, which --no-inject turns off: drop --no-inject.' };
  return injectCookiesOf(flags, '--inject-cookie');
}
