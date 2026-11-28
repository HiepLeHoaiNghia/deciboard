import { spawn } from 'node:child_process';

export type RunCommand = (command: string, args: string[]) => void;

const detached: RunCommand = (command, args) => {
  spawn(command, args, { stdio: 'ignore', detached: true })
    .on('error', () => undefined)
    .unref();
};

/** `DECIBOARD_HEADLESS=1` (or `true`): nothing may open a window or a notification on the person's screen. Tests and measurements set it. */
export const isHeadless = (env: NodeJS.ProcessEnv = process.env): boolean => env.DECIBOARD_HEADLESS === '1' || env.DECIBOARD_HEADLESS === 'true';

/** Opens `url` in the default browser. Returns false, and runs nothing, when headless. Never throws. */
export function openUrl(url: string, options: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform; run?: RunCommand } = {}): boolean {
  if (isHeadless(options.env)) return false;
  const platform = options.platform ?? process.platform;
  const [command, args] = platform === 'darwin' ? ['open', [url]] : platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    (options.run ?? detached)(command, args as string[]);
  } catch {
    // no browser here: the address is printed anyway
  }
  return true;
}
