// living-docs-exempt — this repo has no docs/features; README and docs/sharing.md are updated in the same change.
import { createInterface } from 'node:readline';

/**
 * Asks on stderr (stdout stays clean for the command's output) and reads one line from the terminal. A terminal that closes before
 * an answer (Ctrl+D, a pipe that ended) is a "no": the question must never be left waiting for an answer that cannot come.
 */
export function askYesNo(question: string): Promise<boolean> {
  return new Promise((resolve) => {
    const terminal = createInterface({ input: process.stdin, output: process.stderr });
    terminal.once('close', () => resolve(false));
    terminal.question(`${question}Proceed? [y/N] `, (answer) => {
      resolve(/^y(es)?$/i.test(answer.trim()));
      terminal.close();
    });
  });
}
