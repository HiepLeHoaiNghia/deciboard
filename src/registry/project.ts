import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export interface Project {
  /** The full folder: two projects with the same name differ here. */
  root: string;
  name: string;
}

/**
 * The git checkout that holds the round (`.git` as a folder, or as a file in a worktree), or else the folder the round lies in.
 * Until rounds carry their own project (#12) this is the best answer the files give.
 */
export function projectOf(roundPath: string): Project {
  const start = dirname(roundPath);
  for (let folder = start; ; folder = dirname(folder)) {
    if (existsSync(join(folder, '.git'))) return { root: folder, name: basename(folder) };
    if (dirname(folder) === folder) break;
  }
  return { root: start, name: basename(start) };
}
