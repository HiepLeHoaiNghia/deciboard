#!/usr/bin/env node

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { defaultHistory } from '../history/history';
import { defaultRegistry } from '../registry/registry';
import { createDeciboardMcpServer } from './server';

const commandDir = dirname(fileURLToPath(import.meta.url));
const server = createDeciboardMcpServer(commandDir, defaultRegistry(), defaultHistory(), process.cwd());
const transport = new StdioServerTransport();

await server.connect(transport);
