import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  type Dirent,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync
} from 'node:fs';
import { join, sep } from 'node:path';

/** A folder name that tells the agent nothing: `work-` and six hex digits. */
export const neutralDirName = (): string => `work-${randomBytes(3).toString('hex')}`;

/**
 * A new empty sandbox folder under `base`, given by its real path: `lsof` reports the real path of a process's working folder
 * (`/private/var/...` on macOS where the temp folder says `/var/...`), and the simulated person matches processes by that folder.
 */
export function createSandboxDir(base: string): string {
  const root = realpathSync(base);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const dir = join(root, neutralDirName());
    try {
      mkdirSync(dir);
      return dir;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  throw new Error(`Could not create a sandbox folder under ${base}`);
}

/** True when `dir` holds a symbolic link named like the product: a path back into the source repo. */
export function holdsLinkToProduct(dir: string): boolean {
  try {
    return readdirSync(dir).some((name) => /deciboard/i.test(name) && lstatSync(join(dir, name)).isSymbolicLink());
  } catch {
    return false;
  }
}

/**
 * The PATH an agent run gets: the user's own bin folder and any folder that holds a link into the source repo are removed, so a bare
 * `deciboard` cannot reach the checkout (a past run followed such a link and read its README).
 */
export function sanitizePath(
  path: string,
  options: { home: string; isLeaky?: (dir: string) => boolean }
): string {
  const { home, isLeaky = holdsLinkToProduct } = options;
  return path
    .split(':')
    .filter((dir) => dir !== '' && dir !== `${home}/.local/bin` && !isLeaky(dir))
    .join(':');
}

const insideFolder = (dir: string, target: string): boolean => target === dir || target.startsWith(dir + sep);

function* walk(dir: string): Generator<{ path: string; isDirectory: boolean; isLink: boolean }> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const isLink = entry.isSymbolicLink();
    yield { path, isDirectory: entry.isDirectory(), isLink };
    if (entry.isDirectory() && !isLink) yield* walk(path);
  }
}

/** What would let a run reach outside its folder: links that point out, and files that name the source repo. */
export function scanSandbox(dir: string, sourceRepo: string): string[] {
  const root = realpathSync(dir);
  const problems: string[] = [];
  for (const { path, isDirectory, isLink } of walk(dir)) {
    if (isLink) {
      let target = '';
      try {
        target = realpathSync(path);
      } catch {
        target = '(dangling)';
      }
      if (!insideFolder(root, target)) problems.push(`symlink ${path} points outside the sandbox (${target})`);
      continue;
    }
    if (isDirectory) continue;
    let text = '';
    try {
      if (statSync(path).size > 2_000_000) continue;
      text = readFileSync(path, 'utf8');
    } catch {
      continue;
    }
    if (text.includes(sourceRepo)) problems.push(`${path} names the source repo (${sourceRepo})`);
  }
  return problems;
}

/** Deletes every README (any case, any extension) so the package docs are not reachable. */
export function removeReadmes(dir: string): void {
  for (const { path, isDirectory, isLink } of walk(dir)) {
    if (!isDirectory && !isLink && /^readme(\..*)?$/i.test(path.split(sep).pop() ?? '')) rmSync(path, { force: true });
  }
}

/** Removes the folder even when it holds read-only files; harmless when it is already gone. */
export function cleanupSandbox(dir: string): void {
  const unlock = (current: string) => {
    let entries: Dirent[];
    try {
      chmodSync(current, 0o700);
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) unlock(path);
      else if (!entry.isSymbolicLink()) chmodSync(path, 0o600);
    }
  };
  unlock(dir);
  rmSync(dir, { recursive: true, force: true });
}

/** Runs `work` in a fresh sandbox and removes it afterwards, whether `work` finishes or throws. */
export async function withSandbox<T>(base: string, work: (dir: string) => Promise<T>): Promise<T> {
  const dir = createSandboxDir(base);
  try {
    return await work(dir);
  } finally {
    cleanupSandbox(dir);
  }
}
