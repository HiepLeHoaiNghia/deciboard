// node e2e/setup-smoke.mjs   (needs `pnpm run build`; never touches your home folder: HOME and CODEX_HOME are temporary)
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

import { check, results } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const cli = join(root, 'dist/cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'deciboard-setup-'));
const home = join(work, 'home');
const codexHome = join(work, 'codex');
// Claude Code ignores HOME when CLAUDE_CONFIG_DIR is set (it is, inside some hosts): without this it would write into the real config.
const claudeHome = join(work, 'claude');
const project = join(work, 'project');
for (const folder of [home, codexHome, claudeHome, project]) mkdirSync(folder);
// os.homedir() reads HOME on Linux and macOS but USERPROFILE on Windows: both point at the temporary home.
const env = { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: codexHome, CLAUDE_CONFIG_DIR: claudeHome, DECIBOARD_HEADLESS: '1' };
// `command -v` is a shell word; Windows has `where`.
const installed = (name) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8' }).status === 0;

try {
  const out = execFileSync(process.execPath, [cli, 'enable'], { cwd: project, env, encoding: 'utf8' });
  for (const file of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.cursor/rules/deciboard.mdc']) {
    check(existsSync(join(project, file)), `enable writes ${file}`);
  }
  check(readFileSync(join(project, 'GEMINI.md'), 'utf8').includes('Mandatory Decision Protocol'), 'GEMINI.md carries the decision protocol (Gemini CLI reads it, not AGENTS.md)');
  const mcpPath = join(root, 'dist/mcp.mjs');
  // A path with a backslash is written between single quotes, so that a shell takes it as one word.
  const shown = process.platform === 'win32' ? `'${mcpPath}'` : mcpPath;
  check(out.includes(`claude mcp add deciboard -- node ${shown}`), 'it prints the Claude Code command with the path of this build');
  check(out.includes(`codex mcp add deciboard -- node ${shown}`), 'it prints the Codex command');
  check(out.includes(`gemini mcp add --scope user deciboard node ${shown}`), 'it prints the Gemini CLI command');
  check(out.includes('"mcpServers"') && out.includes('Nothing below was run for you'), 'it prints the JSON entry for Cursor, omp and others, and says it ran nothing');
  check(!existsSync(join(claudeHome, '.claude.json')) && !existsSync(join(codexHome, 'config.toml')), 'enable registered nothing by itself');

  // The printed commands, run for real against temporary configs.
  const line = (prefix) => out.split('\n').find((text) => text.includes(prefix))?.replace(/^\s*(Claude Code|Codex|Gemini CLI)\s+/, '');
  const registered = [
    ['claude', line('claude mcp add'), () => readFileSync(join(claudeHome, '.claude.json'), 'utf8')],
    ['codex', line('codex mcp add'), () => readFileSync(join(codexHome, 'config.toml'), 'utf8')],
    ['gemini', line('gemini mcp add'), () => readFileSync(join(home, '.gemini/settings.json'), 'utf8')]
  ];
  for (const [name, command, read] of registered) {
    if (!installed(name)) {
      console.log(`  SKIP  ${name} is not installed here`);
      continue;
    }
    const run = spawnSync('sh', ['-c', command], { cwd: project, env, encoding: 'utf8' });
    let text = '';
    try {
      text = read();
    } catch {
      text = '';
    }
    check(run.status === 0 && text.includes('deciboard') && text.includes(mcpPath), `${name}: the printed command registers the server (exit ${run.status})`);
  }

  // The registered command starts a server that tells the client when and how to use it.
  const client = new Client({ name: 'setup-smoke', version: '0.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [mcpPath], cwd: project }));
  const instructions = client.getInstructions() ?? '';
  check(instructions.includes('deciboard_present_round') && /instead of asking a multiple-choice question in chat/.test(instructions), 'the server tells the client to call the tool instead of asking in chat');
  check(instructions.includes('`insert`') && instructions.includes('`diagram`') && instructions.includes('--cookie'), 'the instructions carry the UI, diagram and login rules');
  const tool = (await client.listTools()).tools.find((entry) => entry.name === 'deciboard_present_round');
  check(/instead of asking a multiple-choice question in chat/.test(tool?.description ?? ''), 'the tool description says when to call it');
  await client.close();

  const gone = execFileSync(process.execPath, [cli, 'disable'], { cwd: project, env, encoding: 'utf8' });
  check(!existsSync(join(project, 'GEMINI.md')) && gone.includes('GEMINI.md'), 'disable takes GEMINI.md away again');

  // `deciboard setup`: one command for the whole machine, against the real claude, codex and gemini (when installed), in fresh temporary folders.
  const home2 = join(work, 'home2');
  const claude2 = join(work, 'claude2');
  const codex2 = join(work, 'codex2');
  // An existing Claude folder makes Claude Code count as "here" (setup never creates it): it is made only when claude is really installed.
  for (const folder of [home2, codex2, ...(installed('claude') ? [claude2] : [])]) mkdirSync(folder);
  const env2 = { ...env, HOME: home2, USERPROFILE: home2, CLAUDE_CONFIG_DIR: claude2, CODEX_HOME: codex2 };
  const setup = (...flags) => spawnSync(process.execPath, [cli, 'setup', ...flags], { cwd: project, env: env2, encoding: 'utf8' });
  const before = setup('--check');
  check(before.status === 1 && before.stdout.includes('to do'), `setup --check says what is missing and exits 1 (exit ${before.status})`);
  check(!existsSync(join(claude2, 'CLAUDE.md')) && !existsSync(join(claude2, 'skills')), 'setup --check wrote nothing');
  const refused = spawnSync(process.execPath, [cli, 'setup'], { cwd: project, env: env2, encoding: 'utf8', input: '' });
  check(refused.status === 1 && /--yes/.test(refused.stderr), 'without --yes and without a terminal it changes nothing and says how to go on');
  const applied = setup('--yes');
  check(applied.status === 0 && applied.stdout.includes('After setup:'), `setup --yes finishes (exit ${applied.status})`);
  check(existsSync(join(home2, '.agents/skills/deciboard/SKILL.md')), 'the skill is in the shared agents folder');
  check(installed('claude') ? existsSync(join(claude2, 'skills/deciboard/SKILL.md')) : !existsSync(join(claude2, 'skills')), 'and in the Claude Code folder (CLAUDE_CONFIG_DIR) only when Claude Code is installed');
  if (installed('claude')) {
    check(readFileSync(join(claude2, 'CLAUDE.md'), 'utf8').includes('Deciboard Decision Gate'), 'the Claude Code rule file is in CLAUDE_CONFIG_DIR, not in ~/.claude');
    check(!existsSync(join(home2, '.claude')), 'nothing was written into ~/.claude when CLAUDE_CONFIG_DIR is set');
    check(readFileSync(join(claude2, '.claude.json'), 'utf8').includes(mcpPath), 'Claude Code has the MCP server');
  }
  if (installed('codex')) {
    check(readFileSync(join(codex2, 'AGENTS.md'), 'utf8').includes('Mandatory Decision Protocol'), 'the Codex rule file is in CODEX_HOME');
    check(readFileSync(join(codex2, 'config.toml'), 'utf8').includes(mcpPath), 'Codex has the MCP server');
  }
  if (installed('gemini')) {
    check(readFileSync(join(home2, '.gemini/GEMINI.md'), 'utf8').includes('Mandatory Decision Protocol'), 'the Gemini CLI rule file is in ~/.gemini');
    check(readFileSync(join(home2, '.gemini/settings.json'), 'utf8').includes(mcpPath), 'Gemini CLI has the MCP server');
  }
  const again = setup('--yes');
  check(again.status === 0 && again.stdout.includes('Already set up'), 'running setup again changes nothing');
  const after = setup('--check');
  check(after.status === 0 && after.stdout.includes('Everything that is here is set up'), `setup --check then exits 0 (exit ${after.status})`);
} catch (error) {
  check(false, `the smoke test crashed: ${error instanceof Error ? error.message : String(error)}`);
}
rmSync(work, { recursive: true, force: true });
const failed = results.filter((r) => !r.ok);
console.log(`\nSetup smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length > 0 ? 1 : 0);
