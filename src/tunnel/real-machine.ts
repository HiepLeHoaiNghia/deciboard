// plan: projects/deciboard/plans/tunnel-setup (P2). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join } from 'node:path';

import { type TunnelProcess } from './tunnel-run';
import { type TunnelMachine, paths } from './tunnel-setup';

/** The real machine: `cloudflared` from the PATH, files in the person's home. Only `main.ts` and the MCP server make one. */
export function realTunnel(env: NodeJS.ProcessEnv = process.env): { machine: TunnelMachine; proc: TunnelProcess } {
  const machine: TunnelMachine = {
    platform: platform(),
    home: homedir(),
    stateDir: env.DECIBOARD_HOME || join(homedir(), '.deciboard'),
    run: (args) =>
      new Promise((done) => {
        const out: Buffer[] = [];
        const err: Buffer[] = [];
        const child = spawn('cloudflared', args, { stdio: ['ignore', 'pipe', 'pipe'] });
        child.stdout.on('data', (part: Buffer) => out.push(part));
        child.stderr.on('data', (part: Buffer) => err.push(part));
        child.on('error', () => done({ code: 127, stdout: '', stderr: 'cloudflared was not found.' }));
        child.on('close', (code) => done({ code: code ?? 1, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') }));
      }),
    exists: (path) => existsSync(path),
    read: (path) => {
      try {
        return readFileSync(path, 'utf8');
      } catch {
        return undefined;
      }
    },
    write: (path, text) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text, { mode: 0o600 });
    },
    login: (timeoutMs) =>
      new Promise((done) => {
        const child = spawn('cloudflared', ['tunnel', 'login'], { stdio: ['ignore', 'ignore', 'inherit'] });
        const cert = paths(machine).cert;
        const until = Date.now() + timeoutMs;
        const finish = (ok: boolean) => {
          clearInterval(timer);
          child.kill();
          done(ok);
        };
        const timer = setInterval(() => {
          if (existsSync(cert)) finish(true);
          else if (Date.now() > until) finish(false);
        }, 1000);
        child.on('error', () => finish(false));
        child.on('exit', () => setTimeout(() => finish(existsSync(cert)), 500));
      })
  };
  const proc: TunnelProcess = {
    spawn: (args, logPath) => {
      mkdirSync(dirname(logPath), { recursive: true });
      const log = openSync(logPath, 'a');
      try {
        const child = spawn('cloudflared', args, { detached: true, stdio: ['ignore', log, log] });
        child.on('error', () => undefined);
        child.unref();
        return child.pid;
      } finally {
        closeSync(log);
      }
    },
    alive: (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    },
    kill: (pid) => {
      try {
        process.kill(pid, 'SIGTERM');
        return true;
      } catch {
        return false;
      }
    },
    foreground: (args) =>
      new Promise((done) => {
        const child = spawn('cloudflared', args, { stdio: 'inherit' });
        child.on('error', () => done(127));
        child.on('close', (code) => done(code ?? 1));
      })
  };
  return { machine, proc };
}
