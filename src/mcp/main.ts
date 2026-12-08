#!/usr/bin/env node
// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { defaultHistory } from '../history/history';
import { defaultShareStore } from '../share/share-store';
import { realTunnel } from '../tunnel/real-machine';
import { defaultRegistry } from '../registry/registry';
import { createDeciboardMcpServer } from './server';

const commandDir = dirname(fileURLToPath(import.meta.url));
const server = createDeciboardMcpServer(commandDir, defaultRegistry(), defaultHistory(), process.cwd(), defaultShareStore(), realTunnel());
const transport = new StdioServerTransport();

await server.connect(transport);
