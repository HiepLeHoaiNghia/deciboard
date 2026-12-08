#!/usr/bin/env node
// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { openUrl } from '../host/open-url';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defaultShareStore } from '../share/share-store';
import { realCloudflared } from '../tunnel/real-cloudflared';
import { realTunnel } from '../tunnel/real-machine';
import { defaultHistory } from '../history/history';
import { defaultRegistry } from '../registry/registry';
import { defaultAssets } from './assets';
import { askYesNo } from './confirm';
import { realMachine } from './real-machine';
import { run } from './run';


const result = await run(process.argv.slice(2), {
  out: (text) => void process.stdout.write(text),
  err: (text) => void process.stderr.write(text),
  assets: defaultAssets(dirname(fileURLToPath(import.meta.url))),
  openBrowser: (url) => void openUrl(url),
  registry: defaultRegistry(),
  history: defaultHistory(),
  shares: defaultShareStore(),
  tunnel: realTunnel(),
  cloudflared: realCloudflared(),
  confirm: process.stdin.isTTY ? askYesNo : undefined,
  rulesDir: process.cwd(),
  commandDir: dirname(fileURLToPath(import.meta.url)),
  machine: realMachine(),
  interrupt: (handler) => {
    const onInt = () => handler('SIGINT');
    const onTerm = () => handler('SIGTERM');
    process.on('SIGINT', onInt);
    process.on('SIGTERM', onTerm);
    return () => {
      process.off('SIGINT', onInt);
      process.off('SIGTERM', onTerm);
    };
  }
});

const alive = result.host ?? result.keepAlive;
if (alive) {
  const stop = () => void alive.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
} else {
  process.exitCode = result.code;
}
