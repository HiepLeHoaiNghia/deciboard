// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTargetWatcher, type TargetWatcher } from './target-watch';

type Sent = { url: string; headers: Record<string, string> };

/** A target that answers from a script: `answer(sent, count)` is the Response for the `count`-th request. */
function target(answer: (sent: Sent, count: number) => Response | Promise<Response>) {
  const requests: Sent[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const sent = { url: String(url), headers: { ...(init?.headers as Record<string, string> | undefined) } };
    requests.push(sent);
    return answer(sent, requests.length);
  });
  return { requests, fetcher: fetcher as unknown as typeof fetch };
}

const page = (body: string, headers: Record<string, string> = {}, status = 200) =>
  new Response(status === 304 ? null : body, { status, headers: { 'content-type': 'text/html', ...headers } });

let changes: number[];
let watcher: TargetWatcher | undefined;

const watch = (fetcher: typeof fetch, intervalMs = 1000) => {
  watcher = createTargetWatcher({
    url: 'http://127.0.0.1:9/page.html',
    fetcher,
    intervalMs,
    onChange: () => changes.push(Date.now())
  });
  watcher.start();
  return watcher;
};
/** Lets `seconds` of the clock pass, polls included. */
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-19T10:00:00Z'));
  changes = [];
});

afterEach(() => {
  watcher?.stop();
  watcher = undefined;
  vi.useRealTimers();
});

describe('the poll', () => {
  it('asks once a second, the first time at once, and never more often', async () => {
    const t = target(() => page('<p>a</p>'));
    watch(t.fetcher);
    await pass(0);
    expect(t.requests).toHaveLength(1);
    await pass(5.5);
    expect(t.requests).toHaveLength(6);
  });

  it('asks the address of the target, as it was given', async () => {
    const t = target(() => page('<p>a</p>'));
    watch(t.fetcher);
    await pass(0);
    expect(t.requests[0].url).toBe('http://127.0.0.1:9/page.html');
  });

  it('does not ask again while the last answer is still coming: a slow target is not hammered', async () => {
    let release: (reply: Response) => void = () => undefined;
    const t = target((_sent, count) =>
      count === 1
        ? new Promise<Response>((resolve) => {
            release = resolve;
          })
        : page('<p>a</p>')
    );
    watch(t.fetcher);
    await pass(5);
    expect(t.requests).toHaveLength(1);
    release(page('<p>a</p>'));
    await pass(1.5);
    expect(t.requests.length).toBeGreaterThan(1);
    expect(t.requests.length).toBeLessThan(4);
  });

  it('stops when told to', async () => {
    const t = target(() => page('<p>a</p>'));
    watch(t.fetcher).stop();
    await pass(10);
    expect(t.requests.length).toBeLessThanOrEqual(1);
    const after = t.requests.length;
    await pass(10);
    expect(t.requests).toHaveLength(after);
  });

  it('starts once: a second start does not double the polling', async () => {
    const t = target(() => page('<p>a</p>'));
    const started = watch(t.fetcher);
    started.start();
    await pass(2.5);
    expect(t.requests).toHaveLength(3);
  });
});

describe('an unchanged page', () => {
  it('never says changed: the same ETag, answered 304 to the conditional request', async () => {
    const t = target((sent) =>
      sent.headers['if-none-match'] === '"v1"' ? page('', {}, 304) : page('<p>a</p>', { etag: '"v1"' })
    );
    watch(t.fetcher);
    await pass(10);
    expect(changes).toEqual([]);
    expect(t.requests[0].headers['if-none-match']).toBeUndefined();
    expect(t.requests[1].headers['if-none-match']).toBe('"v1"');
  });

  it('never says changed: the same ETag on a target that ignores the conditional request', async () => {
    const t = target(() => page('<p>a</p>', { etag: '"v1"' }));
    watch(t.fetcher);
    await pass(10);
    expect(changes).toEqual([]);
  });

  it('never says changed: no validators, the same body', async () => {
    const t = target(() => page('<p>a</p>'));
    watch(t.fetcher);
    await pass(10);
    expect(changes).toEqual([]);
  });

  it('never says changed: Last-Modified that has settled, answered 304 to If-Modified-Since', async () => {
    const lastModified = 'Mon, 19 Oct 2026 09:00:00 GMT';
    const t = target((sent) =>
      sent.headers['if-modified-since'] === lastModified
        ? page('', {}, 304)
        : page('<p>a</p>', { 'last-modified': lastModified, date: new Date().toUTCString() })
    );
    watch(t.fetcher);
    await pass(10);
    expect(changes).toEqual([]);
    expect(t.requests[1].headers['if-modified-since']).toBe(lastModified);
  });
});

describe('a changed page', () => {
  it('says changed once when the ETag changes, then stays quiet', async () => {
    let etag = '"v1"';
    const t = target((sent) =>
      sent.headers['if-none-match'] === etag ? page('', {}, 304) : page(`<p>${etag}</p>`, { etag })
    );
    watch(t.fetcher);
    await pass(3);
    etag = '"v2"';
    await pass(3);
    expect(changes).toHaveLength(1);
    await pass(10);
    expect(changes).toHaveLength(1);
  });

  it('says changed when Last-Modified moves', async () => {
    let modified = 'Mon, 19 Oct 2026 09:00:00 GMT';
    const t = target((sent) =>
      sent.headers['if-modified-since'] === modified
        ? page('', {}, 304)
        : page(`<p>${modified}</p>`, { 'last-modified': modified, date: new Date().toUTCString() })
    );
    watch(t.fetcher);
    await pass(3);
    modified = 'Mon, 19 Oct 2026 09:59:00 GMT';
    await pass(3);
    expect(changes).toHaveLength(1);
  });

  it('says changed when the body changes and there is no validator (a content hash)', async () => {
    let body = '<p>a</p>';
    const t = target(() => page(body));
    watch(t.fetcher);
    await pass(3);
    body = '<p>b</p>';
    await pass(3);
    expect(changes).toHaveLength(1);
    expect(t.requests.every((sent) => sent.headers['if-none-match'] === undefined)).toBe(true);
  });

  it('sees an edit in the same second as the last one: a Last-Modified that is that fresh is no validator', async () => {
    const now = () => new Date().toUTCString();
    let body = '<p>a</p>';
    const t = target(() => page(body, { 'last-modified': now(), date: now() }));
    watch(t.fetcher);
    await pass(2);
    body = '<p>b</p>';
    await pass(2);
    expect(changes).toHaveLength(1);
    expect(t.requests.every((sent) => sent.headers['if-modified-since'] === undefined)).toBe(true);
  });

  it('does not say changed for the first answer: the page it starts from is the baseline', async () => {
    const t = target(() => page('<p>a</p>', { etag: '"v1"' }));
    watch(t.fetcher);
    await pass(0);
    expect(changes).toEqual([]);
  });
});

describe('a poll that fails', () => {
  it('is ignored: a refused connection, a 500 and a 404 say nothing and keep the baseline', async () => {
    const t = target((_sent, count) => {
      if (count === 3) {
        throw new Error('ECONNREFUSED');
      }
      if (count === 4) {
        return page('boom', {}, 500);
      }
      if (count === 5) {
        return page('gone', {}, 404);
      }
      return page('<p>a</p>', { etag: '"v1"' });
    });
    watch(t.fetcher);
    await pass(8);
    expect(t.requests.length).toBeGreaterThanOrEqual(8);
    expect(changes).toEqual([]);
  });

  it('keeps going: a change after the failures is still seen, once', async () => {
    let up = true;
    let etag = '"v1"';
    const t = target(() => {
      if (!up) {
        throw new Error('down');
      }
      return page(`<p>${etag}</p>`, { etag });
    });
    watch(t.fetcher);
    await pass(2);
    up = false;
    await pass(3);
    up = true;
    etag = '"v2"';
    await pass(3);
    expect(changes).toHaveLength(1);
  });

  it('is not a change when the target is down for a while and comes back as it was', async () => {
    let up = true;
    const t = target(() => {
      if (!up) {
        throw new Error('down');
      }
      return page('<p>a</p>');
    });
    watch(t.fetcher);
    await pass(2);
    up = false;
    await pass(5);
    up = true;
    await pass(5);
    expect(changes).toEqual([]);
  });

  it('gives up on an answer that never comes, so one hung request does not end the watching', async () => {
    const t = target((_sent, count) =>
      count === 1
        ? new Promise<Response>(() => {
            // never answers
          })
        : page('<p>a</p>')
    );
    watch(t.fetcher);
    await pass(30);
    expect(t.requests.length).toBeGreaterThan(2);
  });
});

describe('a page that changes on every request (no reload loop)', () => {
  it('says changed at most once per interval, and stops after a few: the frame is not reloaded in a loop', async () => {
    let served = 0;
    const t = target(() => page(`<p>${(served += 1)}</p>`));
    watch(t.fetcher);
    await pass(20);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.length).toBeLessThanOrEqual(3);
    for (let at = 1; at < changes.length; at += 1) {
      expect(changes[at] - changes[at - 1]).toBeGreaterThanOrEqual(1000);
    }
  });

  it('after a long run of changes says nothing more however long it goes on', async () => {
    let served = 0;
    const t = target(() => page(`<p>${(served += 1)}</p>`));
    watch(t.fetcher);
    await pass(10);
    const early = changes.length;
    await pass(60);
    expect(changes.length).toBe(early);
  });

  it('says changed once more when the page settles, so the frame ends on the page as it is now', async () => {
    let served = 0;
    let settled = false;
    const t = target(() => page(settled ? '<p>final</p>' : `<p>${(served += 1)}</p>`));
    watch(t.fetcher);
    await pass(10);
    const early = changes.length;
    settled = true;
    await pass(5);
    expect(changes.length).toBe(early + 1);
    await pass(10);
    expect(changes.length).toBe(early + 1);
  });

  it('a page edited three times in three seconds by an agent is shown at the end (the last edit is not lost)', async () => {
    let body = '<p>v1</p>';
    const t = target(() => page(body));
    watch(t.fetcher);
    await pass(3);
    for (const next of ['<p>v2</p>', '<p>v3</p>', '<p>v4</p>']) {
      body = next;
      await pass(1);
    }
    await pass(5);
    expect(changes.length).toBeGreaterThanOrEqual(1);
    expect(changes.length).toBeLessThanOrEqual(3);
  });
});
