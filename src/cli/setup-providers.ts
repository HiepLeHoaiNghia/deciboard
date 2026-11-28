import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { McpLauncher } from './mcp-register';
import { resolveUserPath, type UserPaths } from './user-paths';

/** What `setup` needs from the machine; `main.ts` supplies the real one and a test gives its own. */
export type Machine = UserPaths & {
  /** Runs a program and says how it ended; never throws (a program that is not there ends with code 127). */
  exec: (file: string, args: string[]) => Promise<{ code: number; out: string }>;
  /** Whether a program is on the `PATH`. */
  onPath: (name: string) => boolean;
};

/** Where a user-level file really is on this machine. */
export const resolveIn = (machine: Machine) => resolveUserPath(machine);

export type ProviderState = 'absent' | 'registered' | 'missing';

export type Provider = {
  id: string;
  name: string;
  /** `absent`: not on this machine, nothing to do. `registered`: Deciboard is already there. `missing`: it is there and Deciboard is not. */
  state: (machine: Machine) => Promise<ProviderState>;
  /** Registers Deciboard; `ok: false` says why, so the person can do it by hand. */
  register: (machine: Machine, launcher: McpLauncher) => Promise<{ ok: boolean; note: string }>;
  /** The line to run by hand. */
  manual: (launcher: McpLauncher) => string;
};

const words = (launcher: McpLauncher): string[] => [launcher.command, ...launcher.args];

/** A provider with a command line of its own: `<cli> mcp get` (or `list`) says whether Deciboard is registered, `<cli> mcp add` registers it. */
function cliProvider(options: {
  id: string;
  name: string;
  cli: string;
  /** The arguments that ask about Deciboard, and how to read the answer. */
  ask: { args: string[]; found: (result: { code: number; out: string }) => boolean };
  add: (launcher: McpLauncher) => string[];
}): Provider {
  return {
    id: options.id,
    name: options.name,
    state: async (machine) => {
      if (!machine.onPath(options.cli)) return 'absent';
      return options.ask.found(await machine.exec(options.cli, options.ask.args)) ? 'registered' : 'missing';
    },
    register: async (machine, launcher) => {
      const result = await machine.exec(options.cli, options.add(launcher));
      return { ok: result.code === 0, note: result.code === 0 ? '' : result.out.trim().split('\n').slice(-1)[0] ?? '' };
    },
    manual: (launcher) => `${options.cli} ${options.add(launcher).join(' ')}`
  };
}

/** The value as a plain object, or `undefined` (an array, a number and `null` are not one). */
const objectOf = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : undefined;

/** Adds `deciboard` to the `mcpServers` of a JSON config and leaves every other key as it is; a file that is not JSON is never overwritten (a copy of the old one is kept once as `.bak`). */
export function addToMcpJson(path: string, launcher: McpLauncher): { ok: boolean; note: string } {
  let config: Record<string, unknown> = {};
  if (existsSync(path)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(path, 'utf8'));
    } catch {
      return { ok: false, note: `${path} is not valid JSON, left as it is` };
    }
    const object = objectOf(parsed);
    if (!object) return { ok: false, note: `${path} is not a JSON object, left as it is` };
    config = object;
    if (!existsSync(`${path}.bak`)) copyFileSync(path, `${path}.bak`);
  }
  const servers = objectOf(config.mcpServers) ?? {};
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ ...config, mcpServers: { ...servers, deciboard: launcher } }, null, 2)}\n`);
  return { ok: true, note: '' };
}

/** A provider that reads an MCP config file: found by its folder, registered by adding the entry. */
function fileProvider(options: { id: string; name: string; folder: string; file: string; cli: string }): Provider {
  const path = (machine: Machine) => join(machine.home, options.file);
  return {
    id: options.id,
    name: options.name,
    state: async (machine) => {
      // Present when its folder is there or its program is on the PATH: the same test as for its rule file, so one step never makes the other appear.
      if (!existsSync(join(machine.home, options.folder)) && !machine.onPath(options.cli)) return 'absent';
      try {
        const servers = objectOf(objectOf(JSON.parse(readFileSync(path(machine), 'utf8')))?.mcpServers);
        return servers && 'deciboard' in servers ? 'registered' : 'missing';
      } catch {
        return 'missing';
      }
    },
    register: async (machine, launcher) => addToMcpJson(path(machine), launcher),
    manual: (launcher) => `add "deciboard": ${JSON.stringify(launcher)} to "mcpServers" in ~/${options.file}`
  };
}

const registeredByGet = (result: { code: number; out: string }) => result.code === 0 && !/No MCP server named|not found/i.test(result.out);

export const PROVIDERS: readonly Provider[] = [
  cliProvider({
    id: 'claude',
    name: 'Claude Code',
    cli: 'claude',
    ask: { args: ['mcp', 'get', 'deciboard'], found: registeredByGet },
    add: (launcher) => ['mcp', 'add', '--scope', 'user', 'deciboard', '--', ...words(launcher)]
  }),
  cliProvider({
    id: 'codex',
    name: 'Codex',
    cli: 'codex',
    ask: { args: ['mcp', 'get', 'deciboard'], found: registeredByGet },
    add: (launcher) => ['mcp', 'add', 'deciboard', '--', ...words(launcher)]
  }),
  cliProvider({
    id: 'gemini',
    name: 'Gemini CLI',
    cli: 'gemini',
    ask: { args: ['mcp', 'list'], found: (result) => /^\S+\s+deciboard:/m.test(result.out) },
    add: (launcher) => ['mcp', 'add', '--scope', 'user', 'deciboard', ...words(launcher)]
  }),
  fileProvider({ id: 'omp', name: 'omp', folder: '.omp/agent', file: '.omp/agent/mcp.json', cli: 'omp' }),
  fileProvider({ id: 'cursor', name: 'Cursor', folder: '.cursor', file: '.cursor/mcp.json', cli: 'cursor' })
];
