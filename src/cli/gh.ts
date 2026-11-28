import { execFile } from 'node:child_process';

export type GhResult = { code: number; stdout: string; stderr: string };
export type Gh = (args: string[]) => Promise<GhResult>;

/** Runs `gh` with these arguments and no shell. A missing `gh` rejects (ENOENT); a command that fails resolves with its exit code. */
export const runGh: Gh = (args) =>
  new Promise((resolve, reject) => {
    execFile('gh', args, { encoding: 'utf8', timeout: 60_000 }, (error, stdout, stderr) => {
      if (error && (error as NodeJS.ErrnoException).code === 'ENOENT') return reject(error);
      const code = error ? (typeof (error as { code?: unknown }).code === 'number' ? ((error as { code: number }).code) : 1) : 0;
      resolve({ code, stdout, stderr });
    });
  });
