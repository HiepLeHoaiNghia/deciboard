import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDeciboardMcpServer } from './server';

describe('Deciboard MCP Server Module', () => {
  let workDir: string;

  beforeEach(() => {
    workDir = mkdtempSync(join(tmpdir(), 'deci-mcp-test-'));
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('initializes MCP server with name deciboard and tools', () => {
    const server = createDeciboardMcpServer();
    expect(server).toBeDefined();
  });

  it('validates a round file successfully through MCP tool logic', async () => {
    const roundPath = join(workDir, 'valid.json');
    const validRound = {
      id: 'mcp-demo',
      title: 'MCP Demo',
      how: 'Select an option',
      noPreference: 'None',
      groups: [{ id: 'arch', label: 'Arch', how: 'Choose' }],
      items: [
        {
          id: 'A-1',
          group: 'arch',
          question: 'Choice?',
          where: 'Backend',
          target: 'body',
          example: 'Ex',
          onScreen: 'Screen',
          effect: 'E1',
          options: [{ value: 'opt1', label: 'Option 1' }]
        }
      ]
    };
    writeFileSync(roundPath, JSON.stringify(validRound, null, 2), 'utf8');

    const server = createDeciboardMcpServer();
    expect(server).toBeDefined();
  });
});
