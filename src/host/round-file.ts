import { readFile } from 'node:fs/promises';

import type { Round } from '../core/round-types';
import { type RoundError, validateRound } from '../core/round-validate';

/** The round file could not be opened; `lines` are the messages to print, `count` the problems in it. */
export class RoundRefused extends Error {
  constructor(
    readonly lines: string[],
    readonly count = 1
  ) {
    super(lines.join('\n'));
    this.name = 'RoundRefused';
  }
}

export const linesOf = (errors: RoundError[]): string[] =>
  errors.flatMap((error) => [`${error.path}: ${error.message}`, `  fix: ${error.fix}`]);

/** The validated round, or a `RoundRefused` that names the file and lists what to change. */
export async function loadRound(path: string): Promise<Round> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new RoundRefused([
      `Cannot read the round file ${path}: ${error instanceof Error ? error.message : String(error)}`
    ]);
  }
  const result = validateRound(text);
  if (!result.ok) {
    throw new RoundRefused([`${path} is not a valid round:`, ...linesOf(result.errors)], result.errors.length);
  }
  return result.round;
}
