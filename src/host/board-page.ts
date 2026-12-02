import type { IncomingMessage, ServerResponse } from 'node:http';

import { z } from 'zod';

import type { Round } from '../core/round-types';
import type { History } from '../history/history';

import { writeAnswersFile } from './answers-io';
import type { Registration } from './board-registration';
import { keepDecision } from './history-hook';
import { escape, json, readBody } from './http-util';
import { fileForSave } from './revisions';
import { bodySchema } from './save-body';

/** HTML shell served at `/__rb/` for the board UI. */
export const boardHtml = (title: string, root: string): string =>
  `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
  `<meta name="referrer" content="strict-origin-when-cross-origin">` +
  `<title>Review board · ${escape(title)}</title><link rel="stylesheet" href="${root}/board.css"></head>` +
  `<body><div id="rb-app"></div><script type="module" src="${root}/board.js"></script></body></html>`;

type SaveDeps = {
  round: Round;
  roundPath: string;
  answersPath: string;
  now: () => string;
  history?: History;
  registration: () => Registration | undefined;
};

/** Serialized writer for `POST /__rb/answers`, keeping concurrent saves ordered on disk. */
export function createAnswersSaver(deps: SaveDeps) {
  let writing: Promise<unknown> = Promise.resolve();
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (!/^application\/json/i.test(req.headers['content-type'] ?? '')) {
      return json(res, 415, { error: 'Send the answers as application/json.' });
    }
    let parsed: z.infer<typeof bodySchema>;
    try {
      parsed = bodySchema.parse(JSON.parse(await readBody(req)));
    } catch (error) {
      return json(res, error instanceof Error && error.message === 'too large' ? 413 : 400, {
        error: 'The body must be {"answers": {"<item id>": {"answer": "<value>", "note": "…", "timestamp": "…"}}}.'
      });
    }
    const written = writing.then(async () => {
      const saved = await fileForSave(deps.round, deps.answersPath, parsed, deps.now());
      await writeAnswersFile(deps.answersPath, saved);
      return saved;
    });
    writing = written.catch(() => undefined);
    try {
      const file = await written;
      deps.registration()?.update(file);
      keepDecision(deps.history, deps.round, deps.roundPath, file, deps.now());
      json(res, 200, file);
    } catch (error) {
      json(res, 500, {
        error: `Cannot write ${deps.answersPath}: ${error instanceof Error ? error.message : String(error)}`
      });
    }
  };
}
