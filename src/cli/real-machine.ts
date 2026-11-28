import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

import type { Machine } from './setup-providers';
import { userPathsFrom } from './user-paths';

const GIVE_UP_MS = 60_000;

/** The machine this process runs on: the home folder, a program run to its end (never throws), and the `PATH`. */
export function realMachine(): Machine {
  return {
    ...userPathsFrom(process.env, homedir()),
    exec: (file, args) =>
      new Promise((resolve) => {
        const child = spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: GIVE_UP_MS });
        let out = '';
        child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString('utf8')));
        child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString('utf8')));
        child.on('error', (error: NodeJS.ErrnoException) => resolve({ code: error.code === 'ENOENT' ? 127 : 1, out: `${out}${error.message}` }));
        child.on('close', (code) => resolve({ code: code ?? 1, out }));
      }),
    onPath: (name) =>
      (process.env.PATH ?? '').split(delimiter).some((folder) => {
        try {
          accessSync(join(folder, name), constants.X_OK);
          return true;
        } catch {
          return false;
        }
      })
  };
}
