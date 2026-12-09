// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { join } from 'node:path';

import { reply } from './http-util';

const TYPES: Record<string, string> = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };

/** Answers with one file the build wrote (`board.js`, `board.css`), or says the build is missing. */
export async function serveAsset(res: ServerResponse, boardDir: string, name: string): Promise<void> {
  try {
    reply(res, 200, TYPES[name.split('.').pop() ?? ''], await readFile(join(boardDir, name)));
  } catch {
    reply(res, 404, 'text/plain', `${name} is not built. Run: pnpm run build`);
  }
}
