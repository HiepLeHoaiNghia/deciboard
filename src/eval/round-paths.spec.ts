// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { roundPathsFrom } from './install';
import type { AgentEvent } from './types';

const cmd = (command: string): AgentEvent => ({ kind: 'command', command });

// The eval harness drives agents in a POSIX sandbox: it is for Linux and macOS, so these specs do not run on Windows.
describe.skipIf(process.platform === 'win32')('where the agent put its round', () => {
  const sandbox = '/var/w/work-1';

  it('R3: the path given to ask or open is the round, absolute or relative to the sandbox, without shell trimmings', () => {
    expect(
      roundPathsFrom(
        [
          cmd('npx deciboard ask /tmp/round.json 2>&1 | grep -v "npm warn"'),
          cmd('npx deciboard ask round.json --no-open'),
          cmd(`npx deciboard open "decisions/order api.round.json" --port 0 --wait`),
          cmd('npx deciboard validate other.json'),
          cmd('echo hello')
        ],
        sandbox
      )
    ).toEqual(['/tmp/round.json', '/var/w/work-1/round.json', '/var/w/work-1/decisions/order api.round.json']);
  });

  it('R4: the same path named twice is listed once; no ask means no round', () => {
    expect(roundPathsFrom([cmd('npx deciboard ask r.json'), cmd('npx deciboard ask ./r.json')], sandbox)).toEqual(['/var/w/work-1/r.json']);
    expect(roundPathsFrom([cmd('npx deciboard schema')], sandbox)).toEqual([]);
  });
});
