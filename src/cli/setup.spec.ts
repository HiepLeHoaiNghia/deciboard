// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseArgs } from './args';
import { disableRules, getTargets } from './enable';
import type { Io } from './io';
import { run } from './run';
import { addToMcpJson, type Machine, resolveIn } from './setup-providers';
import { SETUP_SKILL_MD, SKILL_FILES, SKILL_TEXT } from './skill';

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'deci-setup-'));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

/** A machine with the given programs on its PATH, whose `claude` and `codex` keep a list of registered servers like the real ones. */
function machineWith(programs: string[]): { machine: Machine; calls: string[]; registered: Set<string> } {
  const calls: string[] = [];
  const registered = new Set<string>();
  const machine: Machine = {
    home,
    claudeDir: join(home, '.claude'),
    codexDir: join(home, '.codex'),
    onPath: (name) => programs.includes(name),
    exec: (file, args) => {
      calls.push(`${file} ${args.join(' ')}`);
      if (args[0] === 'mcp' && args[1] === 'get') return Promise.resolve(registered.has(file) ? { code: 0, out: 'deciboard: ok' } : { code: 1, out: `No MCP server named "${args[2]}"` });
      if (args[0] === 'mcp' && args[1] === 'add') {
        registered.add(file);
        return Promise.resolve({ code: 0, out: 'Added' });
      }
      if (args[0] === 'mcp' && args[1] === 'list') return Promise.resolve({ code: 0, out: registered.has(file) ? '✓ deciboard: node x (stdio)\n' : '' });
      return Promise.resolve({ code: 127, out: 'not found' });
    }
  };
  return { machine, calls, registered };
}
const MCP_SERVER = join('/work/deciboard/dist', 'mcp.mjs');
const ioFor = (machine: Machine, options: { confirm?: (question: string) => Promise<boolean> } = {}) => {
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = {
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    assets: { boardDir: '', pageScript: null },
    openBrowser: () => undefined,
    machine,
    commandDir: '/work/deciboard/dist',
    confirm: options.confirm
  };
  return { io, text: () => out.join(''), errors: () => err.join('') };
};

describe('deciboard setup', () => {
  it('T1: --check reports what is missing for the providers that are here, writes nothing and exits 1', async () => {
    const { machine, calls } = machineWith(['claude', 'codex']);
    const { io, text } = ioFor(machine);
    const result = await run(['setup', '--check'], io);
    expect(result.code).toBe(1);
    expect(text()).toContain('Claude Code');
    expect(text()).toMatch(/to do\s+Claude Code\s+~[\\/]\.claude[\\/]CLAUDE\.md/);
    expect(text()).toMatch(/absent\s+Gemini CLI\s+not on this machine/);
    expect(calls.some((call) => call.includes(' mcp add '))).toBe(false);
    expect(existsSync(join(home, '.claude'))).toBe(false);
  });

  it('T2: --yes writes the rule file, the skill and the registration only for the providers that are here, then says it is done', async () => {
    mkdirSync(join(home, '.omp/agent'), { recursive: true });
    writeFileSync(join(home, '.omp/agent/mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'x', args: [] } } }));
    const { machine, calls } = machineWith(['claude', 'codex']);
    const { io, text } = ioFor(machine);
    const result = await run(['setup', '--yes'], io);
    expect(result.code).toBe(0);
    expect(readFileSync(join(home, '.claude/CLAUDE.md'), 'utf8')).toContain('Deciboard Decision Gate');
    expect(readFileSync(join(home, '.codex/AGENTS.md'), 'utf8')).toContain('Mandatory Decision Protocol');
    expect(readFileSync(join(home, '.omp/agent/AGENTS.md'), 'utf8')).toContain('Mandatory Decision Protocol');
    expect(existsSync(join(home, '.gemini'))).toBe(false);
    expect(existsSync(join(home, '.claude/skills/deciboard/SKILL.md'))).toBe(true);
    expect(calls.filter((call) => call.includes(' mcp add '))).toEqual([
      'claude mcp add --scope user deciboard -- npx -y -p deciboard deciboard-mcp',
      'codex mcp add deciboard -- npx -y -p deciboard deciboard-mcp'
    ].map((line) => line.replace('npx -y -p deciboard deciboard-mcp', `node ${MCP_SERVER}`)));
    const omp = JSON.parse(readFileSync(join(home, '.omp/agent/mcp.json'), 'utf8'));
    expect(Object.keys(omp.mcpServers)).toEqual(['other', 'deciboard']);
    expect(existsSync(join(home, '.omp/agent/mcp.json.bak'))).toBe(true);
    expect(text()).toContain('After setup:');
    expect(text()).toContain('use Deciboard');
  });

  it('T3: running it again changes nothing: it says it is already set up and registers nothing twice', async () => {
    const { machine, calls } = machineWith(['claude']);
    await run(['setup', '--yes'], ioFor(machine).io);
    const adds = calls.filter((call) => call.includes(' mcp add ')).length;
    const again = ioFor(machine);
    const result = await run(['setup', '--yes'], again.io);
    expect(result.code).toBe(0);
    expect(again.text()).toContain('Already set up');
    expect(calls.filter((call) => call.includes(' mcp add ')).length).toBe(adds);
  });

  it('T4: without --yes it asks, and writes nothing unless the person says yes; with no way to ask it stops and says how', async () => {
    const asked = machineWith(['claude']);
    const no = ioFor(asked.machine, { confirm: () => Promise.resolve(false) });
    expect((await run(['setup'], no.io)).code).toBe(1);
    expect(existsSync(join(home, '.claude'))).toBe(false);
    const silent = ioFor(machineWith(['claude']).machine);
    expect((await run(['setup'], silent.io)).code).toBe(1);
    expect(silent.errors()).toContain('--yes');
    expect(existsSync(join(home, '.claude'))).toBe(false);
    const yes = ioFor(asked.machine, { confirm: () => Promise.resolve(true) });
    expect((await run(['setup'], yes.io)).code).toBe(0);
    expect(existsSync(join(home, '.claude/CLAUDE.md'))).toBe(true);
  });

  it('T5: a failed registration is reported with the line to run by hand, and the exit code is 1', async () => {
    const { machine } = machineWith(['gemini']);
    const failing: Machine = { ...machine, exec: (file, args) => (args[1] === 'add' ? Promise.resolve({ code: 1, out: 'untrusted folder' }) : machine.exec(file, args)) };
    const { io, text } = ioFor(failing);
    const result = await run(['setup', '--yes'], io);
    expect(result.code).toBe(1);
    expect(text()).toContain('Needs you:');
    expect(text()).toContain('untrusted folder');
    expect(text()).toContain(`By hand: gemini mcp add --scope user deciboard node ${MCP_SERVER}`);
  });

  it('T6: --no-mcp leaves the MCP tool alone, and a flag it does not know is refused', async () => {
    const { machine, calls } = machineWith(['claude']);
    await run(['setup', '--yes', '--no-mcp'], ioFor(machine).io);
    expect(calls).toEqual([]);
    expect(parseArgs(['setup', '--bogus']).kind).toBe('error');
    expect(parseArgs(['setup', '--check', '--yes']).kind).toBe('error');
  });
});

describe('the MCP config file of omp and Cursor', () => {
  it('T7: an entry is added next to the others; a file that is not JSON, or not an object, is never overwritten', () => {
    const path = join(home, 'mcp.json');
    writeFileSync(path, '{ not json');
    expect(addToMcpJson(path, { command: 'node', args: ['a'] }).ok).toBe(false);
    expect(readFileSync(path, 'utf8')).toBe('{ not json');
    writeFileSync(path, '[1,2]');
    expect(addToMcpJson(path, { command: 'node', args: ['a'] }).ok).toBe(false);
    writeFileSync(path, JSON.stringify({ theme: 'dark', mcpServers: { keep: { command: 'k' } } }));
    expect(addToMcpJson(path, { command: 'node', args: ['a'] }).ok).toBe(true);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ theme: 'dark', mcpServers: { keep: { command: 'k' }, deciboard: { command: 'node', args: ['a'] } } });
  });
});

describe('where Claude Code and Codex keep their files', () => {
  it('T8: with CLAUDE_CONFIG_DIR and CODEX_HOME set, the rule file and the skill go where those programs read them, not into ~/.claude and ~/.codex', async () => {
    const { machine } = machineWith(['claude', 'codex']);
    const moved: Machine = { ...machine, claudeDir: join(home, 'profiles/claude-a'), codexDir: join(home, 'profiles/codex-a') };
    const { io, text } = ioFor(moved);
    expect((await run(['setup', '--yes'], io)).code).toBe(0);
    expect(readFileSync(join(home, 'profiles/claude-a/CLAUDE.md'), 'utf8')).toContain('Deciboard Decision Gate');
    expect(existsSync(join(home, 'profiles/claude-a/skills/deciboard/SKILL.md'))).toBe(true);
    expect(readFileSync(join(home, 'profiles/codex-a/AGENTS.md'), 'utf8')).toContain('Mandatory Decision Protocol');
    expect(existsSync(join(home, '.claude'))).toBe(false);
    expect(existsSync(join(home, '.codex'))).toBe(false);
    expect(text()).toContain(join('~', 'profiles', 'claude-a', 'CLAUDE.md'));
  });
});

describe('a program that is on the PATH but has no folder yet', () => {
  it('T9: its rule file and its MCP entry are both made in one run (the folder the first step creates must not turn the second into a new task)', async () => {
    const { machine } = machineWith(['omp']);
    const first = ioFor(machine);
    expect((await run(['setup', '--yes'], first.io)).code).toBe(0);
    expect(JSON.parse(readFileSync(join(home, '.omp/agent/mcp.json'), 'utf8')).mcpServers.deciboard.command).toBe('node');
    expect(readFileSync(join(home, '.omp/agent/AGENTS.md'), 'utf8')).toContain('Mandatory Decision Protocol');
    const again = ioFor(machine);
    expect((await run(['setup', '--yes'], again.io)).code).toBe(0);
    expect(again.text()).toContain('Already set up');
  });
});

describe('what the person already has is not changed', () => {
  it('T10: their rule text stays as it is around our block, an entry named deciboard is not touched, an edited skill file is left and reported, and disable gives the rule file back as it was', async () => {
    const { machine } = machineWith(['codex', 'omp']);
    mkdirSync(join(home, '.codex'), { recursive: true });
    const mine = '# My global rules\n\nKeep answers short.\n';
    writeFileSync(join(home, '.codex/AGENTS.md'), mine);
    mkdirSync(join(home, '.omp/agent'), { recursive: true });
    const config = { mcpServers: { deciboard: { command: 'my-own-launcher', args: ['--x'] }, other: { command: 'o', args: [] } }, theme: 'dark' };
    writeFileSync(join(home, '.omp/agent/mcp.json'), JSON.stringify(config));
    mkdirSync(join(home, '.agents/skills/deciboard'), { recursive: true });
    writeFileSync(join(home, '.agents/skills/deciboard/SKILL.md'), '# my edited skill\n');

    const { io, text } = ioFor(machine);
    expect((await run(['setup', '--yes'], io)).code).toBe(1);

    const codex = readFileSync(join(home, '.codex/AGENTS.md'), 'utf8');
    expect(codex.startsWith(mine.trimEnd())).toBe(true);
    expect(codex).toContain('Mandatory Decision Protocol');
    expect(JSON.parse(readFileSync(join(home, '.omp/agent/mcp.json'), 'utf8'))).toEqual(config);
    expect(existsSync(join(home, '.omp/agent/mcp.json.bak'))).toBe(false);
    expect(readFileSync(join(home, '.agents/skills/deciboard/SKILL.md'), 'utf8')).toBe('# my edited skill\n');
    expect(text()).toContain('Needs you:');
    expect(text()).toContain('is not this version of the skill');

    disableRules({ global: true, targetDir: home, resolve: resolveIn(machine) });
    expect(readFileSync(join(home, '.codex/AGENTS.md'), 'utf8')).toBe(mine);
  });

  it('T11: the setup skill names every user-level file that setup writes, and the commands it promises exist', () => {
    for (const target of getTargets(true)) expect(SETUP_SKILL_MD, target.relPath).toContain(`~/${target.relPath}`);
    for (const command of ['deciboard setup --check', 'deciboard setup --yes', 'deciboard disable --global', 'deciboard enable']) expect(SETUP_SKILL_MD).toContain(command);
    expect(parseArgs(['setup', '--check']).kind).toBe('setup');
    expect(parseArgs(['setup', '--yes']).kind).toBe('setup');
    expect(parseArgs(['disable', '--global']).kind).toBe('disable');
    expect(SKILL_FILES.filter((relative) => SKILL_TEXT[relative] === SETUP_SKILL_MD)).toEqual(['.claude/skills/deciboard-setup/SKILL.md', '.agents/skills/deciboard-setup/SKILL.md']);
  });
});
