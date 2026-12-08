// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { lastOptionPerItem, pickBoardPort, sandboxPorts } from './human';

// The eval harness drives agents in a POSIX sandbox (lsof, bwrap): it is for Linux and macOS, so these specs do not run on Windows.
describe.skipIf(process.platform === 'win32')('the simulated person', () => {
  const sandbox = '/tmp/work-abc123';

  it('H1: of two listening processes it picks the one whose folder is inside the sandbox, never a lookalike folder', () => {
    const port = pickBoardPort(
      [
        { pid: 1, cwd: '/tmp/someone-else', listenPorts: [4001] },
        { pid: 2, cwd: '/tmp/work-abc1234', listenPorts: [4002] },
        { pid: 3, cwd: sandbox, listenPorts: [5002] },
        { pid: 4, cwd: `${sandbox}/sub`, listenPorts: [] }
      ],
      sandbox
    );
    expect(port).toBe(5002);
    expect(
      pickBoardPort([{ pid: 4, cwd: `${sandbox}/deep/er`, listenPorts: [5003] }], sandbox)
    ).toBe(5003);
  });

  it('H2: with no process in the sandbox there is no board and nothing is picked', () => {
    expect(pickBoardPort([{ pid: 1, cwd: '/tmp/other', listenPorts: [4001] }], sandbox)).toBeUndefined();
    expect(pickBoardPort([], sandbox)).toBeUndefined();
    expect(pickBoardPort([{ pid: 5, cwd: sandbox, listenPorts: [] }], sandbox)).toBeUndefined();
  });

  it('H3: for every item the last real option is chosen, never the "no preference" choice', () => {
    const round = JSON.parse(readFileSync(join(import.meta.dirname, '../host/fixtures/round.json'), 'utf8'));
    const chosen = lastOptionPerItem(round);
    expect(chosen.length).toBe(round.items.length);
    expect(chosen[0]).toEqual({ item: 'A-1', value: 'oldest', label: 'Oldest first' });
    for (const choice of chosen) {
      expect(choice.label).not.toMatch(/no preference/i);
    }
  });
});

describe.skipIf(process.platform === 'win32')('the ports of a sandbox', () => {
  it('H6: every port listened on from inside the sandbox is a candidate, the board and a dev server alike, and none from outside it', () => {
    const sandbox = '/tmp/work-abc123';
    expect(
      sandboxPorts(
        [
          { pid: 1, cwd: sandbox, listenPorts: [4173] },
          { pid: 2, cwd: `${sandbox}/app`, listenPorts: [5001, 5002] },
          { pid: 3, cwd: '/tmp/work-abc1234', listenPorts: [6000] }
        ],
        sandbox
      )
    ).toEqual([4173, 5001, 5002]);
  });
});
