// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { desktopNotifier } from './notify';

type Call = { command: string; args: string[] };
const record = () => {
  const calls: Call[] = [];
  return { calls, run: (command: string, args: string[]) => void calls.push({ command, args }) };
};

describe('the desktop notifier', () => {
  const nasty = 'x" & do shell script "touch /tmp/pwned" & "';

  it('N3: on macOS the title goes in as an argument of the script, never inside the script text', () => {
    const { calls, run } = record();
    desktopNotifier('darwin', run, {})(nasty);
    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe('osascript');
    expect(calls[0].args.at(-1)).toBe(nasty);
    const script = calls[0].args.slice(0, -1).join('\n');
    expect(script).not.toContain('pwned');
    expect(script).toContain('argv');
  });

  it('N3: on Linux the title is one argument of notify-send, after a -- so it cannot be read as an option', () => {
    const { calls, run } = record();
    desktopNotifier('linux', run, {})('--urgency=critical');
    expect(calls).toEqual([{ command: 'notify-send', args: ['--', 'Deciboard', '--urgency=critical'] }]);
  });

  it('N3: on any other system it does nothing, and a failing command does not throw', () => {
    const { calls, run } = record();
    desktopNotifier('win32', run, {})('title');
    expect(calls).toEqual([]);
    expect(() =>
      desktopNotifier(
        'darwin',
        () => {
          throw new Error('no osascript');
        },
        {}
      )('title')
    ).not.toThrow();
  });
});
