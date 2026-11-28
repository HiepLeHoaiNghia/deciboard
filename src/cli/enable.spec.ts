import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AGENTS_RULE, CLAUDE_RULE, CURSOR_MDC, disableRules, enableRules, END_MARKER, START_MARKER } from './enable';

describe('Universal Agent Rule Injection (enable / disable)', () => {
  let workDir: string;

  beforeEach(() => {
    workDir = mkdtempSync(join(tmpdir(), 'deci-rule-test-'));
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('enables rules by creating CLAUDE.md, .cursor mdc, AGENTS.md and GEMINI.md', () => {
    const res = enableRules({ targetDir: workDir });
    expect(res.created.sort()).toEqual(['.cursor/rules/deciboard.mdc', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md']);
    expect(readFileSync(join(workDir, 'GEMINI.md'), 'utf8')).toContain('Mandatory Decision Protocol');

    const claudePath = join(workDir, 'CLAUDE.md');
    const cursorPath = join(workDir, '.cursor/rules/deciboard.mdc');
    const agentsPath = join(workDir, 'AGENTS.md');

    expect(existsSync(claudePath)).toBe(true);
    expect(existsSync(cursorPath)).toBe(true);
    expect(existsSync(agentsPath)).toBe(true);

    const claudeContent = readFileSync(claudePath, 'utf8');
    expect(claudeContent).toContain(START_MARKER);
    expect(claudeContent).toContain(END_MARKER);
    expect(claudeContent).toContain('RFC 2119');
    expect(claudeContent).toContain('<critical>');
  });

  it('every rule file tells the agent to show a UI decision on the real page with --target and ops, without being asked', () => {
    for (const rule of [CLAUDE_RULE, AGENTS_RULE, CURSOR_MDC]) {
      expect(rule).toContain('REAL page');
      expect(rule).toContain('--target <address of the running app>');
      expect(rule).toContain('`ops`');
      expect(rule).toContain('without waiting to be asked');
    }
  });

  it('is idempotent: running enable twice does not duplicate rules', () => {
    enableRules({ targetDir: workDir });
    const res2 = enableRules({ targetDir: workDir });

    expect(res2.updated.length).toBeGreaterThan(0);

    const claudeContent = readFileSync(join(workDir, 'CLAUDE.md'), 'utf8');
    const startCount = (claudeContent.match(/\[deciboard-managed-rule: start\]/g) || []).length;
    expect(startCount).toBe(1);
  });

  it('preserves existing user content when appending or updating', () => {
    const claudePath = join(workDir, 'CLAUDE.md');
    writeFileSync(claudePath, '# Existing User Project Guidelines\nDo not break this line.\n', 'utf8');

    enableRules({ targetDir: workDir });

    const updatedContent = readFileSync(claudePath, 'utf8');
    expect(updatedContent).toContain('# Existing User Project Guidelines');
    expect(updatedContent).toContain('Do not break this line.');
    expect(updatedContent).toContain(START_MARKER);
  });

  it('cleanly disables rules and removes standalone .cursor mdc file', () => {
    enableRules({ targetDir: workDir });
    const cursorPath = join(workDir, '.cursor/rules/deciboard.mdc');
    expect(existsSync(cursorPath)).toBe(true);

    const disRes = disableRules({ targetDir: workDir });
    expect(disRes.removed.length).toBe(4);
    expect(existsSync(cursorPath)).toBe(false);

    // If CLAUDE.md had only the managed rule, it gets cleaned up
    expect(existsSync(join(workDir, 'CLAUDE.md'))).toBe(false);
  });

  it('gives the user back the exact original file after enable then disable', () => {
    const claudePath = join(workDir, 'CLAUDE.md');
    const original = '# Mine\nUse tabs.\n';
    writeFileSync(claudePath, original, 'utf8');

    enableRules({ targetDir: workDir });
    disableRules({ targetDir: workDir });

    expect(readFileSync(claudePath, 'utf8')).toBe(original);
  });

  it('never deletes user text that sits beside a stray start marker (hand-edited file)', () => {
    const agentsPath = join(workDir, 'AGENTS.md');
    writeFileSync(agentsPath, `# Mine\n${START_MARKER}\nhalf block the user wrote\n`, 'utf8');

    enableRules({ targetDir: workDir });
    enableRules({ targetDir: workDir });

    const content = readFileSync(agentsPath, 'utf8');
    expect(content).toContain('half block the user wrote');
    expect(content.split(END_MARKER).length - 1).toBe(1);

    disableRules({ targetDir: workDir });
    expect(readFileSync(agentsPath, 'utf8')).toContain('half block the user wrote');
  });

  it.each([
    ['CLAUDE.md', CLAUDE_RULE],
    ['AGENTS.md', AGENTS_RULE],
    ['Cursor rule', CURSOR_MDC]
  ])('U1: %s sends the agent to the MCP tool or to `deciboard ask`', (_name, rule) => {
    expect(rule).toContain('deciboard_present_round');
    expect(rule).toContain('deciboard ask');
  });

  it.each([
    ['CLAUDE.md', CLAUDE_RULE],
    ['AGENTS.md', AGENTS_RULE],
    ['Cursor rule', CURSOR_MDC]
  ])('U2: %s never names `deciboard open` (the shortest command must not be the one the agent finds)', (_name, rule) => {
    expect(rule).not.toContain('deciboard open');
  });

  it('U3: running enable over rules of the previous version (open --wait) swaps them for the new ones, keeps one block per file, and keeps the user text', () => {
    const legacyBlock = (body: string) => `${START_MARKER}\n${body}\n${END_MARKER}`;
    const legacyClaude = legacyBlock(
      '# Deciboard Decision Gate\n- Otherwise MUST run ONE blocking command: `npx deciboard open <round.json> --port 0 --open --wait`.'
    );
    const legacyAgents = legacyBlock(
      '## Mandatory Decision Protocol\n- run `npx deciboard open <round.json> --port 0 --open --wait`.'
    );
    const legacyCursor =
      '---\nalwaysApply: true\n---\n\nrun `npx deciboard open <round.json> --port 0 --open --wait`\n';
    writeFileSync(join(workDir, 'CLAUDE.md'), `# Mine before\n\n${legacyClaude}\n\n# Mine after\n`, 'utf8');
    writeFileSync(join(workDir, 'AGENTS.md'), `Team notes\n\n${legacyAgents}\n`, 'utf8');
    mkdirSync(join(workDir, '.cursor/rules'), { recursive: true });
    writeFileSync(join(workDir, '.cursor/rules/deciboard.mdc'), legacyCursor, 'utf8');

    enableRules({ targetDir: workDir });

    for (const file of ['CLAUDE.md', 'AGENTS.md', '.cursor/rules/deciboard.mdc']) {
      const text = readFileSync(join(workDir, file), 'utf8');
      expect(text, file).toContain('deciboard ask');
      expect(text, file).not.toContain('deciboard open');
    }
    const claude = readFileSync(join(workDir, 'CLAUDE.md'), 'utf8');
    expect(claude.match(/\[deciboard-managed-rule: start\]/g)).toHaveLength(1);
    expect(claude).toContain('# Mine before');
    expect(claude).toContain('# Mine after');
    const agents = readFileSync(join(workDir, 'AGENTS.md'), 'utf8');
    expect(agents.match(/\[deciboard-managed-rule: start\]/g)).toHaveLength(1);
    expect(agents).toContain('Team notes');
  });

  it('U4: a second enable leaves every file byte for byte as the first one wrote it', () => {
    enableRules({ targetDir: workDir });
    const files = ['CLAUDE.md', 'AGENTS.md', '.cursor/rules/deciboard.mdc'];
    const first = files.map((file) => readFileSync(join(workDir, file), 'utf8'));
    enableRules({ targetDir: workDir });
    const second = files.map((file) => readFileSync(join(workDir, file), 'utf8'));
    expect(second).toEqual(first);
  });

  it('global mode writes the Claude rule where Claude Code reads user instructions (.claude/CLAUDE.md) and disable removes it', () => {
    const res = enableRules({ global: true, targetDir: workDir });
    expect(res.created).toContain('.claude/CLAUDE.md');
    expect(existsSync(join(workDir, '.claude/CLAUDE.md'))).toBe(true);
    expect(existsSync(join(workDir, 'CLAUDE.md'))).toBe(false);

    const dis = disableRules({ global: true, targetDir: workDir });
    expect(dis.removed).toContain('.claude/CLAUDE.md');
    expect(existsSync(join(workDir, '.claude/CLAUDE.md'))).toBe(false);
  });
  it('global mode writes the OMP rule where OMP reads agent instructions (.omp/agent/AGENTS.md) and disable removes it', () => {
    const res = enableRules({ global: true, targetDir: workDir });
    expect(res.created).toContain('.omp/agent/AGENTS.md');
    expect(existsSync(join(workDir, '.omp/agent/AGENTS.md'))).toBe(true);

    const dis = disableRules({ global: true, targetDir: workDir });
    expect(dis.removed).toContain('.omp/agent/AGENTS.md');
    expect(existsSync(join(workDir, '.omp/agent/AGENTS.md'))).toBe(false);
  });

  it('project mode still writes CLAUDE.md at the repo root', () => {
    const res = enableRules({ targetDir: workDir });
    expect(res.created).toContain('CLAUDE.md');
    expect(existsSync(join(workDir, '.claude/CLAUDE.md'))).toBe(false);
  });
});
