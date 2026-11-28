import type { ServerResponse } from 'node:http';

import { createTargetWatcher } from './target-watch';

export type WatchFeed = {
  /** Serves one board an event stream: the current revision at once, the next revision each time the page changes. */
  join: (res: ServerResponse) => void;
  /** Stops polling and ends every stream. */
  close: () => void;
};

type Options = { url: string; intervalMs?: number; headers?: Record<string, string> };

/**
 * The revision is a counter of the changes the host has seen since it started. A board that connects (or reconnects after the
 * stream dropped) is told the revision it is at, so it can tell a change it missed from the page it just loaded. The target is
 * asked about only while at least one board listens.
 */
export function createWatchFeed({ url, intervalMs, headers }: Options): WatchFeed {
  const boards = new Set<ServerResponse>();
  let revision = 0;
  const say = (res: ServerResponse) => res.write(`data: ${JSON.stringify({ revision })}\n\n`);
  const watcher = createTargetWatcher({
    url,
    intervalMs,
    headers,
    onChange: () => {
      revision += 1;
      boards.forEach(say);
    }
  });

  return {
    join: (res) => {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive'
      });
      res.write('retry: 1000\n\n');
      say(res);
      boards.add(res);
      watcher.start();
      res.on('close', () => {
        boards.delete(res);
        if (boards.size === 0) {
          watcher.stop();
        }
      });
    },
    close: () => {
      watcher.stop();
      boards.forEach((res) => res.end());
      boards.clear();
    }
  };
}
