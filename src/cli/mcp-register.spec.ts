// @vitest-environment node
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { mcpLauncher, mcpRegistrationText } from './mcp-register';

describe('the MCP registration `enable` prints', () => {
  it('M1: from a clone or a global link it starts the built server by its path; from the npx cache or node_modules it goes through npx', () => {
    expect(mcpLauncher('/Users/me/deciboard/dist')).toEqual({ command: 'node', args: [join('/Users/me/deciboard/dist', 'mcp.mjs')] });
    expect(mcpLauncher('/Users/me/.npm/_npx/ab12/node_modules/deciboard/dist')).toEqual({ command: 'npx', args: ['-y', '-p', 'deciboard', 'deciboard-mcp'] });
    expect(mcpLauncher('/work/app/node_modules/deciboard/dist')).toEqual({ command: 'npx', args: ['deciboard-mcp'] });
    expect(mcpLauncher(undefined)).toEqual({ command: 'npx', args: ['-y', '-p', 'deciboard', 'deciboard-mcp'] });
  });

  it('M1b: a Windows path of the npx cache or of node_modules (backslashes) goes through npx too, never to a file inside them', () => {
    expect(mcpLauncher(String.raw`C:\Users\me\AppData\Local\npm-cache\_npx\ab12\node_modules\deciboard\dist`)).toEqual({ command: 'npx', args: ['-y', '-p', 'deciboard', 'deciboard-mcp'] });
    expect(mcpLauncher(String.raw`C:\work\app\node_modules\deciboard\dist`)).toEqual({ command: 'npx', args: ['deciboard-mcp'] });
  });

  it('M2: it names the command of Claude Code, Codex and Gemini CLI and the JSON entry of the others, with a path that has a space quoted', () => {
    const server = join('/Users/me/My Tools/deciboard/dist', 'mcp.mjs');
    const text = mcpRegistrationText(mcpLauncher('/Users/me/My Tools/deciboard/dist'));
    expect(text).toContain(`claude mcp add deciboard -- node '${server}'`);
    expect(text).toContain(`codex mcp add deciboard -- node '${server}'`);
    expect(text).toContain(`gemini mcp add --scope user deciboard node '${server}'`);
    const lines = text.split('\n');
    const entry = lines.slice(lines.findIndex((line) => line.includes('add this entry')) + 1, lines.findIndex((line) => line.startsWith('Without it')));
    expect(JSON.parse(entry.map((line) => line.slice(4)).join('\n'))).toEqual({
      mcpServers: { deciboard: { command: 'node', args: [server] } }
    });
    expect(text).toContain('Nothing below was run for you');
  });
});
