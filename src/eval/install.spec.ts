// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { copyApp, neutralizePackageFiles } from './install';

describe('the package files of a sandbox', () => {
  it('S9: package.json names the installed version, not the path of the tarball, and the lock file is gone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eval-pkg-'));
    mkdirSync(join(dir, 'node_modules/deciboard'), { recursive: true });
    writeFileSync(join(dir, 'node_modules/deciboard/package.json'), '{"name":"deciboard","version":"0.1.0"}');
    writeFileSync(
      join(dir, 'package.json'),
      '{"name":"work","private":true,"dependencies":{"deciboard":"file:../../../../var/folders/x/T/h-1/pack-2/deciboard-0.1.0.tgz"}}'
    );
    writeFileSync(join(dir, 'package-lock.json'), '{"packages":{"node_modules/deciboard":{"resolved":"file:../h-1/pack-2/deciboard-0.1.0.tgz"}}}');

    neutralizePackageFiles(dir);

    const text = readFileSync(join(dir, 'package.json'), 'utf8');
    expect(JSON.parse(text).dependencies.deciboard).toBe('0.1.0');
    expect(text).not.toMatch(/file:|\.\.|tgz|pack/);
    expect(existsSync(join(dir, 'package-lock.json'))).toBe(false);
  });
});

describe('the app of a scenario', () => {
  it('S10: its files are copied and its scripts and name join the package.json of the sandbox, which keeps the dependency on the package', () => {
    const sandbox = mkdtempSync(join(tmpdir(), 'eval-app-sandbox-'));
    const app = mkdtempSync(join(tmpdir(), 'eval-app-src-'));
    writeFileSync(join(sandbox, 'package.json'), '{"name":"work","private":true,"dependencies":{"deciboard":"0.1.0"}}');
    mkdirSync(join(app, 'public'));
    writeFileSync(join(app, 'public/index.html'), '<h1>x</h1>');
    writeFileSync(join(app, 'package.json'), '{"name":"site","scripts":{"dev":"node server.mjs"}}');
    copyApp(sandbox, app);
    expect(readFileSync(join(sandbox, 'public/index.html'), 'utf8')).toBe('<h1>x</h1>');
    expect(JSON.parse(readFileSync(join(sandbox, 'package.json'), 'utf8'))).toEqual({
      name: 'site',
      private: true,
      dependencies: { deciboard: '0.1.0' },
      scripts: { dev: 'node server.mjs' }
    });
  });
});
