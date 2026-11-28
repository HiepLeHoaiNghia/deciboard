import { createInterface } from 'node:readline';

/** Asks on stderr (stdout stays clean for the command's output) and reads one line from the terminal. */
export function askYesNo(question: string): Promise<boolean> {
  return new Promise((resolve) => {
    const terminal = createInterface({ input: process.stdin, output: process.stderr });
    terminal.question(`${question}Proceed? [y/N] `, (answer) => {
      terminal.close();
      resolve(/^y(es)?$/i.test(answer.trim()));
    });
  });
}
