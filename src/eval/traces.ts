import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Everything named after the product in `home`, down to five folders deep, except installed packages and what lies under the folders
 * in `skip` (already denied): a skill, a rule file, a link in a bin folder, a cache. An agent that runs `find` for the product finds
 * these, and any of them would teach it how to use it, so the harness denies them too. Sorted; a path inside another listed one is dropped.
 */
export async function discoverTraces(home: string, skip: string[]): Promise<string[]> {
  let listed: string;
  try {
    ({ stdout: listed } = await run('find', [home, '-maxdepth', '5', '(', '-name', 'node_modules', '-prune', ')', '-o', '-iname', '*deciboard*', '-print'], {
      timeout: 30_000,
      maxBuffer: 8_000_000
    }));
  } catch (error) {
    // `find` exits 1 for folders it may not enter but still prints what it found; no output at all means nothing to deny
    listed = error instanceof Error && 'stdout' in error && typeof error.stdout === 'string' ? error.stdout : '';
  }
  const found = listed
    .split('\n')
    .filter(Boolean)
    .filter((path) => !skip.some((folder) => path === folder || path.startsWith(`${folder}/`)))
    .sort();
  return found.filter((path, index) => !found.slice(0, index).some((outer) => path.startsWith(`${outer}/`)));
}
