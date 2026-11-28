/** `--name=value` splits into the name and the value; anything else has no inline value. */
export const splitFlag = (arg: string): [string, string | undefined] => {
  const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
  return eq < 0 ? [arg, undefined] : [arg.slice(0, eq), arg.slice(eq + 1)];
};

const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000 };

/** `30s`, `5m`, `2h` in milliseconds; a bare `0` is no limit; anything else is undefined. */
export function parseDuration(text: string | undefined): number | undefined {
  if (text === '0') {
    return 0;
  }
  const match = /^([1-9]\d*)([smh])$/.exec(text ?? '');
  return match ? Number(match[1]) * UNIT_MS[match[2]] : undefined;
}
