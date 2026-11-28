// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseArgs } from './args';
import type { Io } from './io';
import { run } from './run';

const packageVersion = (JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf8')) as { version: string }).version;

describe('deciboard --version', () => {
  it('V1: --version, -v and version all ask for it', () => {
    for (const word of ['--version', '-v', 'version']) expect(parseArgs([word]), word).toEqual({ kind: 'version' });
  });

  it('V2: it prints the version of package.json alone on one line and exits 0', async () => {
    const out: string[] = [];
    const io: Io = { out: (text) => void out.push(text), err: () => undefined, assets: { boardDir: '', pageScript: null }, openBrowser: () => undefined };
    expect((await run(['--version'], io)).code).toBe(0);
    expect(out.join('')).toBe(`${packageVersion}\n`);
  });
});
