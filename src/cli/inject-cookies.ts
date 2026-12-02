const COOKIE_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
const CONTROL_CHAR = /[\x00-\x1f\x7f]/;

/**
 * Normalizes and validates `--inject-cookie` / MCP `injectCookie` inputs into `"name=value"` pairs.
 * Splits each input on `;` (ignoring an empty trailing segment such as `"a=1;"`), splits each pair on the FIRST `=`
 * (preserving base64/JWT `==` padding), and lets a later cookie of the same name win while preserving first-seen order.
 * A problem never prints any cookie value so tokens cannot leak into logs or error output.
 */
export function injectCookiesOf(inputs: readonly string[]): { cookies: string[] } | { problem: string } {
  const byName = new Map<string, string>();
  for (const raw of inputs) {
    if (CONTROL_CHAR.test(raw)) {
      return { problem: '--inject-cookie cannot contain a line break or control character.' };
    }
    if (raw.trim() === '') {
      return { problem: '--inject-cookie needs "name=value", for example --inject-cookie "session=<dev token>".' };
    }
    const parts = raw.split(';').map((part) => part.trim());
    if (parts.length > 1 && parts[parts.length - 1] === '') {
      parts.pop();
    }
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq < 0) {
        return { problem: '--inject-cookie needs "name=value" (missing "=").' };
      }
      const name = part.slice(0, eq).trim();
      const value = part.slice(eq + 1).trim();
      if (!COOKIE_NAME.test(name)) {
        return { problem: `"${name}" is not a cookie name.` };
      }
      if (value === '') {
        return { problem: `The value of injected cookie "${name}" is empty.` };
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
  return injectCookiesOf(flags);
}
