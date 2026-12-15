// living-docs-exempt — this repo has no docs/features; docs/page-device.md describes the pictures. plan-exempt — issue 39
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ServerResponse } from 'node:http';

import { reply } from './http-util';

/** The folder `deciboard shoot` keeps the pictures of a round in: next to the round file, `round.json` → `round.shots`. */
export const shotsDirOf = (roundPath: string): string => `${roundPath.replace(/\.json$/i, '')}.shots`;

/** The only file names served: what `shoot` writes. No folder, no dot-dot, no other kind of file. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.png$/;

/** Serves one picture of the round's own shots folder; a name that is not one `shoot` writes, or a file that is not there, is a 404. */
export async function serveShot(res: ServerResponse, roundPath: string, name: string): Promise<void> {
  if (!NAME.test(name) || name.includes('..')) return reply(res, 404, 'text/plain', 'No such picture.');
  const bytes = await readFile(join(shotsDirOf(roundPath), name)).catch(() => null);
  if (!bytes) return reply(res, 404, 'text/plain', 'No such picture.');
  reply(res, 200, 'image/png', bytes);
}
