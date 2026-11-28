// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

describe('the entry point of a fresh clone', () => {
  it('E1: the AGENTS.md at the root says, before anything else, to follow the setup skill, and that skill exists', () => {
    const agents = read('AGENTS.md');
    const first = agents.indexOf('## 0.');
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(agents.indexOf('## 1.'));
    expect(agents.slice(first, agents.indexOf('## 1.'))).toContain('.agents/skills/deciboard-setup/SKILL.md');
    expect(existsSync(join(root, '.agents/skills/deciboard-setup/SKILL.md'))).toBe(true);
  });

  it('E2: Claude Code and Gemini CLI, which do not read AGENTS.md, get the same text through an import', () => {
    expect(read('CLAUDE.md')).toContain('@AGENTS.md');
    expect(read('GEMINI.md')).toContain('@AGENTS.md');
  });

  it('E3: the README tells a person who cloned it what to say', () => {
    expect(read('README.md')).toContain('Set up Deciboard on this machine.');
  });
});
