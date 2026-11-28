import { createHash } from 'node:crypto';

export const DEFAULT_EVERY_MS = 1000;

/** A request that has not answered after this long is given up; the next poll goes on. */
const GIVE_UP_MS = 5000;
/** A Last-Modified this close to the `Date` of the answer is no validator: the file may change again within the same second. */
const SETTLED_MS = 2000;

/** How many changes in a row are told before the page is taken to change on every request. */
const MAX_IN_A_ROW = 3;

export type TargetWatcher = { start: () => void; stop: () => void };

type Options = {
  url: string;
  fetcher?: typeof fetch;
  intervalMs?: number;
  /** Headers every poll carries (the cookie or token of a page behind a login). */
  headers?: Record<string, string>;
  /** The page is not the one the last poll saw. */
  onChange: () => void;
};

/** What one answer says about the page: a signature to compare, and the validators to ask with next time. */
type Seen = { signature: string; etag: string | null; since: string | null };

const hashOf = (text: string) => createHash('sha1').update(text).digest('hex');

async function seen(reply: Response): Promise<Seen> {
  const etag = reply.headers.get('etag');
  const modified = reply.headers.get('last-modified');
  const date = Date.parse(reply.headers.get('date') ?? '');
  const settled = modified !== null && Number.isFinite(date) && date - Date.parse(modified) >= SETTLED_MS;
  const since = settled ? modified : null;
  if (etag) {
    await reply.body?.cancel();
    return { signature: `etag:${etag}`, etag, since };
  }
  return { signature: `hash:${hashOf(await reply.text())}`, etag: null, since };
}

/**
 * Polls `url` while it is started. The first answer is the page as it is (no change). Later, the request carries `If-None-Match` or
 * `If-Modified-Since` when the last answer gave a validator (a 304 is "unchanged" and costs no body); an answer without an ETag is
 * compared by a hash of its body. A poll that fails (no connection, a status that is not a page, no answer in time) is ignored and
 * the baseline stays. Polls never overlap: the next one is asked an interval after the last one ended.
 */
export function createTargetWatcher({
  url,
  fetcher = (...args) => fetch(...args),
  intervalMs = DEFAULT_EVERY_MS,
  onChange,
  headers: given = {}
}: Options): TargetWatcher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let controller: AbortController | null = null;
  let baseline: Seen | null = null;

  const ask = async (): Promise<Response> => {
    const mine = new AbortController();
    controller = mine;
    const headers: Record<string, string> = { ...given };
    if (baseline?.etag) {
      headers['if-none-match'] = baseline.etag;
    } else if (baseline?.since) {
      headers['if-modified-since'] = baseline.since;
    }
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      giveUp = setTimeout(
        () => {
          mine.abort();
          reject(new Error('no answer'));
        },
        Math.max(GIVE_UP_MS, intervalMs * 3)
      );
    });
    try {
      // A redirect is not followed: the person's headers (an API key) must not go to another site; a 3xx tells nothing, like any non-2xx.
      return await Promise.race([fetcher(url, { headers, signal: mine.signal, redirect: 'manual' }), late]);
    } finally {
      clearTimeout(giveUp);
    }
  };

  /**
   * A page that changes on every request (a clock, a random id) would reload the frame in a loop. Up to `MAX_IN_A_ROW` changes in a
   * row are told; the ones after are held, and when a poll finds the page as the one before, the held change is told once, so the
   * frame ends on the page as it is now.
   */
  let inARow = 0;
  let held = false;
  const found = (changed: boolean) => {
    inARow = changed ? inARow + 1 : 0;
    if (changed && inARow <= MAX_IN_A_ROW) {
      held = false;
      onChange();
    } else if (changed) {
      held = true;
    } else if (held) {
      held = false;
      onChange();
    }
  };

  const poll = async () => {
    try {
      const reply = await ask();
      if (reply.status === 304 && baseline) {
        return found(false);
      }
      if (reply.status < 200 || reply.status > 299) {
        await reply.body?.cancel();
        return undefined;
      }
      const now = await seen(reply);
      const changed = baseline !== null && baseline.signature !== now.signature;
      baseline = now;
      return found(changed);
    } catch {
      // A poll that fails says nothing: the target may be restarting, or the page behind a login.
      return undefined;
    }
  };

  const loop = async () => {
    await poll();
    if (running) {
      timer = setTimeout(loop, intervalMs);
    }
  };

  return {
    start: () => {
      if (!running) {
        running = true;
        timer = setTimeout(loop, 0);
      }
    },
    stop: () => {
      running = false;
      clearTimeout(timer);
      controller?.abort();
    }
  };
}
