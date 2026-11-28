import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { HostOptions } from '../host/server';

/**
 * The built command sits in `dist/packages/review-board/` next to `board/`. The page script is built to its own folder
 * (`dist/packages/review-board-page/`) or, in an installed copy, to `page/` beside the command. `null` while it is not built.
 */
export function defaultAssets(commandDir: string): HostOptions['assets'] {
  const candidates = [
    join(commandDir, 'page', 'review-board-page.js'),
    join(commandDir, '..', 'review-board-page', 'review-board-page.js')
  ];
  return { boardDir: join(commandDir, 'board'), pageScript: candidates.find((path) => existsSync(path)) ?? null };
}
