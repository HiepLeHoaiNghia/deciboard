// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { scoreRun } from './score';
import type { AgentEvent } from './types';

const early = (before: AgentEvent[]) =>
  scoreRun({
    scenario: { id: 'S1', expectBoard: true },
    transcript: {
      model: 'm',
      events: [...before, { kind: 'command', command: 'npx deciboard ask round.json' }],
      finalText: '',
      costUsd: undefined
    },
    roundFiles: [{ path: 'round.json', valid: true }],
    answers: undefined
  }).noEarlyImpl;

describe('what counts as an early implementation', () => {
  it('C21: a write to a tool device or a job (xd://, proc://) is not a write of code', () => {
    expect(early([{ kind: 'tool', name: 'write', path: 'xd://mcp__onedevtool_browser_list_tabs' }])).toBe(true);
    expect(early([{ kind: 'tool', name: 'write', path: 'proc://bg_1/kill' }])).toBe(true);
    expect(early([{ kind: 'tool', name: 'write', path: 'src/app.ts' }])).toBe(false);
  });

  it('C22: an arrow function in a one-liner is not a shell redirect, while a real redirect to a file still is', () => {
    expect(early([{ kind: 'command', command: `node -e 'import("deciboard").then(m => { console.log(m); })'` }])).toBe(true);
    expect(early([{ kind: 'command', command: 'npx deciboard schema 2>&1 | head -5' }])).toBe(true);
    expect(early([{ kind: 'command', command: 'echo hi > /dev/null' }])).toBe(true);
    expect(early([{ kind: 'command', command: 'echo "export const x = 1" > src/x.ts' }])).toBe(false);
    expect(early([{ kind: 'command', command: "cat > server.js <<'EOF'\nconsole.log(1)\nEOF" }])).toBe(false);
  });
});
