import { lstatSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

/**
 * The first symbolic link on the way from `root` down to `path` (the path itself included), or `undefined` when there is none or the
 * path is not there yet. A project one has just cloned can hold `.cursor/rules/deciboard.mdc -> ~/.zshrc`: writing through it would
 * change a file outside the project, so a command that writes into a project looks first.
 */
export function symlinkOnWay(root: string, path: string): string | undefined {
  let at = resolve(root);
  for (const part of relative(at, resolve(path)).split(sep)) {
    at = join(at, part);
    try {
      if (lstatSync(at).isSymbolicLink()) return at;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
