import { join } from 'node:path';

/** The command an agent client runs to start the MCP server. */
export type McpLauncher = { command: string; args: string[] };

/**
 * How to start the MCP server from where this command runs, so the registration works on this machine:
 * - from the npx cache (published package): `npx -y -p deciboard deciboard-mcp`, because that folder is thrown away;
 * - from a project's `node_modules`: `npx deciboard-mcp`;
 * - from a clone or a global link: `node <folder of this command>/mcp.mjs` (the built server stands alone).
 */
export function mcpLauncher(commandDir: string | undefined): McpLauncher {
  // A Windows path has backslashes: `…\_npx\…` and `…\node_modules\…` are the same places as with `/`.
  const dir = commandDir?.replaceAll('\\', '/');
  if (!commandDir || dir?.includes('/_npx/')) return { command: 'npx', args: ['-y', '-p', 'deciboard', 'deciboard-mcp'] };
  if (dir?.includes('/node_modules/')) return { command: 'npx', args: ['deciboard-mcp'] };
  return { command: 'node', args: [join(commandDir, 'mcp.mjs')] };
}

const shellWord = (word: string): string => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`);

/**
 * What `deciboard enable` prints after the rule files: the command of each provider that registers an MCP server from its own command
 * line (checked with the real `claude`, `codex` and `gemini`), and the JSON entry of the clients that read a config file. Nothing is run.
 */
export function mcpRegistrationText(launcher: McpLauncher): string {
  const start = [launcher.command, ...launcher.args].map(shellWord).join(' ');
  const json = JSON.stringify({ mcpServers: { deciboard: launcher } }, null, 2)
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n');
  return [
    '',
    'Next, register Deciboard as a tool (an MCP server) once per provider, so an agent calls it instead of a shell command. Nothing below was run for you:',
    `  Claude Code  claude mcp add deciboard -- ${start}`,
    `  Codex        codex mcp add deciboard -- ${start}`,
    `  Gemini CLI   gemini mcp add --scope user deciboard ${start}`,
    '  Cursor, omp and other clients: add this entry to their MCP config (Cursor: .cursor/mcp.json, omp: ~/.omp/agent/mcp.json):',
    json,
    'Without it the rules fall back to `deciboard ask`, which does the same through a shell. `deciboard skill install` adds the Deciboard skill for agents that read skills. To do all of this for every provider on the machine in one step, run `deciboard setup`.',
    ''
  ].join('\n');
}
