// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

import type { Round } from '../core/round-types';
import { standaloneHtml } from '../export/standalone-html';
import type { History } from '../history/history';
import type { ShareRecord } from '../share/share-store';

import type { Registration } from './board-registration';
import { isForeign, json, readBody, reply } from './http-util';
import { applyReply } from './reply';

type Deps = {
  round: Round;
  roundPath: string;
  answersPath: string;
  /** Where `board.js` and `board.css` are (the build folder). */
  boardDir: string;
  /** `/__rb`. */
  root: string;
  now: () => string;
  history?: History;
  registration: () => Registration | undefined;
};

/**
 * `GET <root>/answerable`: the board with the round inside it as one file to send (what `share --answerable` writes), for the person who has no
 * link that works. `POST <root>/receive`: the reply that file sent back becomes the answers file, as `deciboard receive` does. Both are the
 * person at this machine's: a visitor with a link, or a page of another site, may not.
 */
export function createFileShare(deps: Deps) {
  const { round, root } = deps;
  const file = `${round.id.replace(/[^A-Za-z0-9._-]/g, '-')}.answerable.html`;
  return async function handle(req: IncomingMessage, res: ServerResponse, path: string, visitor: ShareRecord | undefined, allowed: readonly string[]): Promise<boolean> {
    const method = req.method ?? 'GET';
    const download = method === 'GET' && path === `${root}/answerable`;
    if (!download && !(method === 'POST' && path === `${root}/receive`)) return false;
    if (visitor || (!download && isForeign(req.headers, allowed))) {
      json(res, 403, { error: 'Only the person at this machine can do that.' });
      return true;
    }
    if (download) {
      try {
        const [js, css] = await Promise.all([readFile(join(deps.boardDir, 'board.js'), 'utf8'), readFile(join(deps.boardDir, 'board.css'), 'utf8')]);
        reply(res, 200, 'text/html; charset=utf-8', standaloneHtml(round, { js, css }), { 'content-disposition': `attachment; filename="${file}"`, 'cache-control': 'no-store' });
      } catch {
        json(res, 404, { error: 'The board is not built, so there is nothing to put in the file. Run: pnpm run build' });
      }
      return true;
    }
    let text: string;
    try {
      text = await readBody(req);
    } catch {
      json(res, 413, { error: 'That file is too large to be a reply.' });
      return true;
    }
    const applied = await applyReply(round, deps.roundPath, deps.answersPath, text, deps.now(), deps.history);
    if (applied.kind === 'not-a-reply') json(res, 400, { error: 'That file is not a reply made by a Deciboard page.' });
    else if (applied.kind === 'other-round') json(res, 409, { error: `That reply answers the round "${applied.round}", not this one ("${round.id}").` });
    else {
      deps.registration()?.update(applied.file);
      json(res, 200, { status: applied.file.status, answered: applied.file.answers.length, total: round.items.length, unanswered: applied.file.unanswered.length });
    }
    return true;
  };
}
