// living-docs-exempt — this repo has no docs/features; README and docs/sharing.md are updated in the same change.
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';

import type { Parsed } from './args';
import { enableRules, ruleStatus } from './enable';
import type { Io, Result } from './io';
import { mcpLauncher } from './mcp-register';
import { type Machine, PROVIDERS, type ProviderState, resolveIn } from './setup-providers';
import { installSkill, skillStatus } from './skill';

type SetupArgs = Extract<Parsed, { kind: 'setup' }>;

/** One line of the report: `ok` is done, `todo` is for `setup` to do, `absent` is not on this machine. */
type Row = { group: 'rule' | 'skill' | 'mcp'; name: string; where: string; state: 'ok' | 'todo' | 'absent'; id?: string; rel?: string; rels?: string[] };

/** The program of the provider that reads a user-level rule file (the first folder of its path). */
const RULE_OWNER: Record<string, string> = { '.claude': 'claude', '.codex': 'codex', '.gemini': 'gemini', '.omp': 'omp' };

const tilde = (home: string, path: string) => (path.startsWith(home) ? `~${path.slice(home.length)}` : path);

async function survey(machine: Machine, withMcp: boolean, known?: Set<string>): Promise<Row[]> {
  const resolve = resolveIn(machine);
  const rows: Row[] = [];
  for (const rule of ruleStatus(machine.home, true, resolve)) {
    const present = known ? known.has(rule.relPath) : existsSync(dirname(resolve(rule.relPath))) || machine.onPath(RULE_OWNER[rule.relPath.split('/')[0]]);
    const state = !present ? 'absent' : rule.state === 'current' ? 'ok' : 'todo';
    rows.push({ group: 'rule', name: rule.name, where: tilde(machine.home, resolve(rule.relPath)), state, rel: rule.relPath });
  }
  // The shared `.agents/skills` folder is always a place for the skill; `.claude/skills` only when Claude Code is here, so setup never creates the folder that would make it look installed.
  const claudeHere = rows.some((row) => row.rel === '.claude/CLAUDE.md' && row.state !== 'absent');
  const skills = skillStatus(machine.home, resolve).filter((skill) => claudeHere || !skill.relPath.startsWith('.claude/'));
  rows.push({
    group: 'skill',
    name: 'Deciboard skills',
    where: [...new Set(skills.map((skill) => tilde(machine.home, dirname(dirname(resolve(skill.relPath))))))].join(', '),
    state: skills.every((skill) => skill.state === 'current') ? 'ok' : 'todo',
    rels: skills.map((skill) => skill.relPath)
  });
  if (withMcp) {
    const label: Record<ProviderState, Row['state']> = { absent: 'absent', registered: 'ok', missing: 'todo' };
    const states = await Promise.all(PROVIDERS.map((provider) => provider.state(machine)));
    PROVIDERS.forEach((provider, at) => rows.push({ group: 'mcp', name: provider.name, where: '', state: label[states[at]], id: provider.id }));
  }
  return rows;
}

const TITLE = { rule: 'Rule files (what an agent is told)', skill: 'Skill', mcp: 'MCP tool (what an agent calls)' };
const WORDS = { ok: 'ok     ', todo: 'to do  ', absent: 'absent ' };

function report(rows: Row[]): string {
  const lines: string[] = [];
  for (const group of ['rule', 'skill', 'mcp'] as const) {
    const own = rows.filter((row) => row.group === group);
    if (own.length === 0) continue;
    lines.push(`  ${TITLE[group]}`);
    for (const row of own) lines.push(`    ${WORDS[row.state]} ${row.name.padEnd(16)} ${row.state === 'absent' ? 'not on this machine' : row.where}`.trimEnd());
  }
  return `${lines.join('\n')}\n`;
}

/** How many of the things `setup` would do are still to do on this machine (rules, skill, MCP of each agent that is here). */
export async function setupPending(machine: Machine, withMcp = true): Promise<number> {
  return (await survey(machine, withMcp)).filter((row) => row.state === 'todo').length;
}

/**
 * Makes every provider on this machine use Deciboard, once for all projects: the user-level rule file of each provider that is there,
 * the skill, and the MCP tool registered with each provider's own command or config file. It shows what it will do and asks first
 * (`--yes` for an agent or a script); `--check` only reports. A step that fails is reported with the line to run by hand.
 */
export async function runSetup(args: SetupArgs, io: Io): Promise<Result> {
  const machine = io.machine;
  if (!machine) {
    io.err('setup needs the real machine (its home folder and programs): run it from the deciboard command.\n');
    return { code: 2 };
  }
  const launcher = mcpLauncher(io.commandDir);
  const before = await survey(machine, args.mcp);
  io.out(`Deciboard on this machine:\n${report(before)}`);
  const todo = before.filter((row) => row.state === 'todo');
  if (args.check) {
    io.out(todo.length === 0 ? 'Everything that is here is set up.\n' : 'Not set up yet: run `deciboard setup`.\n');
    return { code: todo.length === 0 ? 0 : 1 };
  }
  if (todo.length === 0) {
    io.out('Already set up. Open your agent and say "use Deciboard to choose between two options".\n');
    return { code: 0 };
  }
  if (!args.yes) {
    if (!io.confirm) {
      io.err('Nothing was changed. Run it again with --yes to apply the "to do" lines above (an agent asks the person first).\n');
      return { code: 1 };
    }
    if (!(await io.confirm('Apply the "to do" lines above?'))) {
      io.out('Nothing was changed.\n');
      return { code: 1 };
    }
  }

  const failures: string[] = [];
  const resolve = resolveIn(machine);
  const rules = todo.flatMap((row) => (row.group === 'rule' && row.rel ? [row.rel] : []));
  if (rules.length > 0) enableRules({ global: true, targetDir: machine.home, only: rules, resolve });
  if (todo.some((row) => row.group === 'skill')) {
    const skill = installSkill({ targetDir: machine.home, resolve, only: todo.find((row) => row.group === 'skill')?.rels });
    skill.refused.forEach((path) => failures.push(`${tilde(machine.home, resolve(path))} is not this version of the skill (an older one, or one you edited): left as it is (deciboard skill install --global --force replaces it and keeps the old file as SKILL.md.bak)`));
  }
  for (const row of todo.filter((entry) => entry.group === 'mcp')) {
    const provider = PROVIDERS.find((entry) => entry.id === row.id);
    const result = provider ? await provider.register(machine, launcher) : { ok: false, note: 'unknown provider' };
    if (!result.ok && provider) failures.push(`${provider.name}: ${result.note || 'it failed'}. By hand: ${provider.manual(launcher)}`);
  }

  const after = await survey(machine, args.mcp, new Set(before.flatMap((row) => (row.group === 'rule' && row.state !== 'absent' && row.rel ? [row.rel] : []))));
  io.out(`\nAfter setup:\n${report(after)}`);
  if (failures.length > 0) io.out(`\nNeeds you:\n${failures.map((line) => `  - ${line}`).join('\n')}\n`);
  const cursor = after.some((row) => row.id === 'cursor' && row.state !== 'absent');
  io.out(
    `\nOpen your agent in any project and say "use Deciboard to choose between two options" or "mock this UI with Deciboard".${
      cursor ? '\nCursor has no user-level rule file: in a project, `deciboard enable` adds .cursor/rules (the MCP tool works in every project already).' : ''
    }\n`
  );
  return { code: after.some((row) => row.state === 'todo') ? 1 : 0 };
}
