import { spawn } from 'node:child_process';
import { isHeadless } from '../host/open-url';

export type RunCommand = (command: string, args: string[]) => void;

const detached: RunCommand = (command, args) => {
  spawn(command, args, { stdio: 'ignore', detached: true })
    .on('error', () => undefined)
    .unref();
};

/**
 * A function that shows a desktop notification. The title of a round is written by an agent, so it is never put into a script: on
 * macOS it is an argument of the AppleScript, on Linux an argument after `--`. Other systems get no notification. Never throws.
 */
export function desktopNotifier(platform: NodeJS.Platform = process.platform, run: RunCommand = detached, env: NodeJS.ProcessEnv = process.env): (title: string) => void {
  return (title) => {
    if (isHeadless(env)) return;
    try {
      if (platform === 'darwin') {
        run('osascript', ['-e', 'on run argv', '-e', 'display notification (item 1 of argv) with title "Deciboard"', '-e', 'end run', title]);
      } else if (platform === 'linux') {
        run('notify-send', ['--', 'Deciboard', title]);
      }
    } catch {
      // no notifier here: the hub page still shows the board
    }
  };
}
