// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { lookup as systemLookup, Resolver } from 'node:dns';
import { request } from 'node:https';

/** What the Share panel shows about the public address. `checking`: no answer seen yet (a new tunnel address can take minutes to resolve for others). */
export type TunnelHealth = { state: 'checking' | 'ok' | 'down'; checkedAt: number | null; since: number; reason: string | null };

/** The header the gate in front of the public address puts on its "closed" answer: the proof that what answered is this board and not the tunnel's own error page. */
export const GATE_HEADER = 'x-deciboard-gate';

type Probe = { ok: true } | { ok: false; reason: string };
export type Asker = (origin: string) => Promise<Probe>;

const resolver = new Resolver();
resolver.setServers(['1.1.1.1', '8.8.8.8']);
const NAME_MISSING: Record<string, true> = { ENOTFOUND: true, ENODATA: true };
const nameMissing = (code: string | undefined): boolean => code !== undefined && Object.hasOwn(NAME_MISSING, code);

/**
 * Looks the name up through public DNS, as a person outside does: the resolver of this machine can keep answering "no such name" for minutes
 * after a new tunnel address exists (seen on a macOS runner). When the public resolvers cannot be reached at all (a network that blocks them),
 * this machine's own resolver is used instead.
 */
const publicLookup = (host: string, options: { all?: boolean }, done: (error: NodeJS.ErrnoException | null, address?: unknown, family?: number) => void): void =>
  resolver.resolve4(host, (error, addresses) => {
    if (!error) return options.all ? done(null, addresses.map((address) => ({ address, family: 4 }))) : done(null, addresses[0], 4);
    if (nameMissing(error.code)) return done(error);
    return systemLookup(host, options as never, done as never);
  });

/** One request to `<origin>/__rb/` with no link: a healthy tunnel to this board answers 401 with the gate's header. */
export const askOutside: Asker = (origin) =>
  new Promise((resolve) => {
    const req = request(`${origin}/__rb/`, { method: 'GET', timeout: 10_000, lookup: publicLookup as never }, (res) => {
      res.resume();
      if (res.statusCode === 401 && res.headers[GATE_HEADER] === 'closed') resolve({ ok: true });
      else resolve({ ok: false, reason: res.statusCode === 401 ? 'something else answers at this address (not this board)' : `the address answers HTTP ${res.statusCode ?? '?'}, not this board` });
    });
    req.on('timeout', () => req.destroy(new Error('no answer in 10 s')));
    req.on('error', (error: NodeJS.ErrnoException) => resolve({ ok: false, reason: nameMissing(error.code) ? 'the address does not exist (any more)' : `cannot reach it: ${error.code ?? error.message}` }));
    req.end();
  });

type Options = { origin: string; ask?: Asker; now?: () => number; everyMs?: number; graceMs?: number };

/**
 * Asks the board's public address every few seconds and keeps the answer. `ok` after one good answer; `down` after two bad ones in a row
 * once it was `ok`, or, for an address that never answered, after `graceMs` (a new address needs a minute or two before others can resolve it).
 */
export function createTunnelHealth({ origin, ask = askOutside, now = Date.now, everyMs = 15_000, graceMs = 180_000 }: Options) {
  const started = now();
  let health: TunnelHealth = { state: 'checking', checkedAt: null, since: started, reason: null };
  let failures = 0;
  let timer: NodeJS.Timeout | undefined;
  let busy = false;

  const settle = (probe: Probe): void => {
    const at = now();
    if (probe.ok) {
      failures = 0;
      health = { state: 'ok', checkedAt: at, since: health.state === 'ok' ? health.since : at, reason: null };
      return;
    }
    failures += 1;
    const down = health.state === 'down' || (health.state === 'ok' ? failures >= 2 : at - started >= graceMs);
    health = { state: down ? 'down' : health.state, checkedAt: at, since: down && health.state !== 'down' ? at : health.since, reason: probe.reason };
  };
  const check = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      settle(await ask(origin));
    } finally {
      busy = false;
    }
  };
  return {
    get: (): TunnelHealth => health,
    check,
    start: (): void => {
      void check();
      timer = setInterval(() => void check(), everyMs);
      timer.unref();
    },
    stop: (): void => clearInterval(timer)
  };
}
