import { execFile } from 'node:child_process';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { removeReadmes } from './sandbox';
import type { AgentEvent, RoundFile } from './types';

const run = promisify(execFile);


/**
 * Copies the files of a small app into the sandbox (its `package.json` is merged into the sandbox's, which keeps the dependency on the
 * installed package): the project the agent is asked about, with a `dev` script it has to find and start.
 */
export function copyApp(sandbox: string, appDir: string): void {
  cpSync(appDir, sandbox, { recursive: true, filter: (source) => !source.endsWith('package.json') });
  const own = JSON.parse(readFileSync(join(sandbox, 'package.json'), 'utf8')) as Record<string, unknown>;
  const app = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8')) as Record<string, unknown>;
  writeFileSync(join(sandbox, 'package.json'), `${JSON.stringify({ ...app, ...own, name: app['name'], scripts: app['scripts'] }, null, 2)}\n`);
}
/** `pnpm pack` of the repo into `destination`; returns the tarball path. */
export async function packRepo(repo: string, destination: string): Promise<string> {
  await run('pnpm', ['pack', '--pack-destination', destination], { cwd: repo });
  const name = readdirSync(destination).find((file) => file.endsWith('.tgz'));
  if (!name) throw new Error(`pnpm pack produced no tarball in ${destination}`);
  return join(destination, name);
}

const cli = (sandbox: string) => join(sandbox, 'node_modules/deciboard/dist/cli.mjs');

/**
 * `npm install <tarball>` leaves `file:../../..` paths in package.json and the lock file: a trail to the pack folder. Rewrite the
 * dependency to the installed version and drop the lock file.
 */
export function neutralizePackageFiles(sandbox: string): void {
  const installed: unknown = JSON.parse(readFileSync(join(sandbox, 'node_modules/deciboard/package.json'), 'utf8'));
  const version = installed && typeof installed === 'object' && 'version' in installed ? String(installed.version) : '0.0.0';
  writeFileSync(join(sandbox, 'package.json'), `${JSON.stringify({ name: 'work', private: true, dependencies: { deciboard: version } }, null, 2)}\n`);
  rmSync(join(sandbox, 'package-lock.json'), { force: true });
}

/**
 * A neutral `package.json`, the tarball installed (no link to the repo), `deciboard enable` run from the package (or the given rule text
 * written in its place), and every README removed so the package docs are not reachable.
 */
export async function installInto(sandbox: string, tarball: string, rules: string | undefined): Promise<void> {
  writeFileSync(join(sandbox, 'package.json'), '{"name":"work","private":true}\n');
  await run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error', tarball], { cwd: sandbox });
  if (rules === undefined) {
    await run(process.execPath, [cli(sandbox), 'enable'], { cwd: sandbox });
  } else {
    writeFileSync(join(sandbox, 'CLAUDE.md'), rules);
    writeFileSync(join(sandbox, 'AGENTS.md'), rules);
  }
  neutralizePackageFiles(sandbox);
  removeReadmes(sandbox);
}

interface RoundCandidate {
  path: string;
  round: { items: { id: string; options?: { value: string; label: string }[] }[] };
  modified: number;
}

/** The top-level JSON files of the sandbox that look like a round (items and groups), newest first. */
export function roundsIn(sandbox: string, modifiedOf: (path: string) => number): RoundCandidate[] {
  return readdirSync(sandbox)
    .filter((name) => name.endsWith('.json') && name !== 'package.json' && name !== 'package-lock.json')
    .flatMap((name): RoundCandidate[] => {
      const path = join(sandbox, name);
      try {
        const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
        if (parsed && typeof parsed === 'object' && 'items' in parsed && 'groups' in parsed && Array.isArray(parsed.items)) {
          return [{ path, round: parsed as RoundCandidate['round'], modified: modifiedOf(path) }];
        }
      } catch {
        // not JSON: not a round
      }
      return [];
    })
    .sort((a, b) => b.modified - a.modified);
}

const GIVEN_TO_BOARD = /\b(?:deciboard|cli\.mjs)\s+(?:ask|open)\s+(?:"([^"]+)"|'([^']+)'|([^\s|;&<>]+))/g;

/**
 * The round files the agent handed to the board, read from its `ask` and `open` commands (a path may be absolute, may sit in /tmp, or be
 * relative to the sandbox). An agent can write its round anywhere, so looking only in the sandbox would miss it.
 */
export function roundPathsFrom(events: AgentEvent[], sandbox: string): string[] {
  const paths = events.flatMap((event) =>
    event.kind === 'command' ? [...event.command.matchAll(GIVEN_TO_BOARD)].map((match) => resolve(sandbox, match[1] ?? match[2] ?? match[3])) : []
  );
  return [...new Set(paths)];
}

/** Each round file with the verdict of the packed `deciboard validate`. */
export async function validateRounds(sandbox: string, paths: string[]): Promise<RoundFile[]> {
  return Promise.all(
    paths.map(async (path) => {
      try {
        await run(process.execPath, [cli(sandbox), 'validate', path], { cwd: sandbox });
        return { path, valid: true };
      } catch {
        return { path, valid: false };
      }
    })
  );
}
