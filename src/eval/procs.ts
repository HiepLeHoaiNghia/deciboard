import { execFile } from 'node:child_process';
import { sep } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Pids of every process whose working folder is the sandbox or inside it (matched by folder, never by command name). */
export async function pidsInSandbox(sandbox: string): Promise<number[]> {
  let output = '';
  try {
    output = (await run('lsof', ['-nP', '-d', 'cwd', '-Fpn'], { encoding: 'utf8', maxBuffer: 20_000_000 })).stdout;
  } catch (error) {
    output = error instanceof Error && 'stdout' in error && typeof error.stdout === 'string' ? error.stdout : '';
  }
  const pids: number[] = [];
  let pid = 0;
  for (const line of output.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    if (line.startsWith('n') && pid && (line.slice(1) === sandbox || line.startsWith(`n${sandbox}${sep}`))) pids.push(pid);
  }
  return pids;
}

/** Kills what is left in the sandbox (a board an agent started and walked away from); returns how many it killed. */
export async function killLeftovers(sandbox: string): Promise<number> {
  const pids = (await pidsInSandbox(sandbox)).filter((pid) => pid !== process.pid);
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
  return pids.length;
}
