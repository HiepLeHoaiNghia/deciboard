/** Headers the board adds to every request it sends to the page under review, by lower-case name. */
export type TargetHeaders = Record<string, string>;

const NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
/** Set by deciboard or by the connection itself: giving one would break the proxy. */
const REFUSED: Record<string, true> = {
  host: true,
  'content-length': true,
  'transfer-encoding': true,
  connection: true,
  upgrade: true,
  'accept-encoding': true
};

/**
 * The headers to send, from name and value pairs: names lower-cased, a `cookie` given twice joined with `; `, a later header of the same
 * name winning. A problem names the header, never its value (a token must not end up in a log).
 */
export function targetHeadersOf(pairs: ReadonlyArray<readonly [string, string]>): { headers: TargetHeaders } | { problem: string } {
  const headers: TargetHeaders = {};
  for (const [rawName, rawValue] of pairs) {
    const name = rawName.trim().toLowerCase();
    const value = rawValue.trim();
    if (!NAME.test(name)) return { problem: `"${rawName.trim()}" is not a header name.` };
    if (Object.hasOwn(REFUSED, name)) return { problem: `The header ${name} is set by deciboard and cannot be given.` };
    if (value === '' || /[\r\n\0]/.test(value)) return { problem: `The value of the header ${name} is empty or has a line break.` };
    headers[name] = name === 'cookie' && headers[name] ? `${headers[name]}; ${value}` : value;
  }
  return { headers };
}

/**
 * `--header "Name: value"` (repeatable) and `--cookie "a=b"` (repeatable) of a command, checked and turned into headers. `undefined`
 * when none was given. They go to the page through the proxy, so they need `--target` and no `--no-inject`.
 */
export function targetHeadersFromFlags(
  headerFlags: readonly string[],
  cookieFlags: readonly string[],
  context: { target: boolean; inject: boolean }
): { headers: TargetHeaders | undefined } | { problem: string } {
  if (headerFlags.length === 0 && cookieFlags.length === 0) return { headers: undefined };
  if (!context.target) return { problem: '--header and --cookie go to the page under review: add --target <url>.' };
  if (!context.inject) return { problem: '--header and --cookie need the proxy, which --no-inject turns off: drop --no-inject.' };
  const pairs: Array<[string, string]> = [];
  for (const flag of headerFlags) {
    const colon = flag.indexOf(':');
    if (colon < 1) return { problem: '--header needs "Name: value", for example --header "Authorization: Bearer <token>".' };
    pairs.push([flag.slice(0, colon), flag.slice(colon + 1)]);
  }
  for (const cookie of cookieFlags) pairs.push(['cookie', cookie]);
  const checked = targetHeadersOf(pairs);
  return 'problem' in checked ? checked : { headers: checked.headers };
}
