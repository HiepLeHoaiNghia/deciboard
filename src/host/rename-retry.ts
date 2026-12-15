// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md and issue #43 describe the failure this answers.
import { rename } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

/** What Windows says when a file cannot be replaced because something else has it open for a moment: the reader that polls the answers, an indexer, a virus scanner. */
const BUSY: Record<string, true> = { EPERM: true, EBUSY: true, EACCES: true };

const codeOf = (error: unknown): string | undefined => (error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined);

export type RenameTools = { rename: (from: string, to: string) => Promise<void>; wait: (ms: number) => Promise<unknown> };

/**
 * Renames `from` over `to`, trying again a few times when the target is busy (`EPERM`, `EBUSY`, `EACCES`): 20 ms, 40 ms, ... up to eight
 * tries in all, about half a second. Any other error, or the last busy one, is thrown as it is. On Windows a rename over a file that is
 * open for reading fails at once instead of waiting; the answers file is read every 600 ms by `open --wait` and `ask`, so a save that
 * hit that moment was lost with "EPERM: operation not permitted, rename".
 */
export async function renameWithRetry(from: string, to: string, tools: RenameTools = { rename, wait: sleep }, tries = 8): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await tools.rename(from, to);
      return;
    } catch (error) {
      const code = codeOf(error);
      if (attempt >= tries || code === undefined || !BUSY[code]) throw error;
      await tools.wait(20 * attempt);
    }
  }
}
