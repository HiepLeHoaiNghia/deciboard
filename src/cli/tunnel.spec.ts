// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { fakeProcess, fakeTunnel, type FakeStart, inHome } from '../tunnel/fake-machine';

import { parseArgs } from './args';
import type { Io } from './io';
import { run } from './run';

describe('deciboard tunnel: the command line', () => {
  it('A1: setup takes an address, a name, a port, --login and --json; status, start, stop and run take only --json', () => {
    expect(parseArgs(['tunnel', 'setup', '--hostname', 'decide.example.com', '--port=4747', '--name', 'mine', '--login', '--json'])).toEqual({ kind: 'tunnel', action: 'setup', hostname: 'decide.example.com', name: 'mine', port: 4747, login: true, json: true });
    expect(parseArgs(['tunnel', 'setup'])).toEqual({ kind: 'tunnel', action: 'setup', hostname: undefined, name: undefined, port: undefined, login: false, json: false });
    expect(parseArgs(['tunnel', 'status', '--json'])).toEqual({ kind: 'tunnel', action: 'status', json: true });
    for (const action of ['start', 'stop', 'run']) expect(parseArgs(['tunnel', action])).toMatchObject({ kind: 'tunnel', action });
  });

  it('A2: a missing or unknown action, a bad port or name, a stray option and a setup option on another action are refused with the usage', () => {
    for (const args of [[], ['nope'], ['setup', '--port', '0'], ['setup', '--port', 'x'], ['setup', '--name', '-bad'], ['setup', '--hostname'], ['setup', '--zzz'], ['setup', 'extra'], ['status', '--hostname', 'a.example.com'], ['start', '--login']]) {
      const parsed = parseArgs(['tunnel', ...args]);
      expect(parsed.kind, args.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message, args.join(' ')).toContain('deciboard tunnel');
    }
  });
});

describe('deciboard tunnel through run()', () => {
  const env = (start: FakeStart = {}, alive: Set<number> = new Set()) => {
    const f = fakeTunnel(start);
    const proc = fakeProcess(alive);
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), assets: { boardDir: '/x', pageScript: null }, openBrowser: () => undefined, tunnel: { machine: f.machine, proc } };
    return { io, f, proc, out: () => out.join(''), err: () => err.join('') };
  };

  it('R1: setup that needs the person exits 7, says what to do in the steps and the last sentence; run again after they did it, it goes on and exits 0', async () => {
    const first = env({ cert: false });
    const stopped = await run(['tunnel', 'setup', '--hostname', 'decide.example.com'], first.io);
    expect(stopped.code).toBe(7);
    expect(first.out()).toContain('! Logged in to Cloudflare');
    expect(first.out()).toContain('run: cloudflared tunnel login');
    expect(first.out()).toContain('then run this again');
    first.f.files.set(inHome('.cloudflared', 'cert.pem'), 'cert');
    const done = await run(['tunnel', 'setup', '--hostname', 'decide.example.com'], first.io);
    expect(done.code).toBe(0);
    expect(first.out()).toContain('✓ Tunnel "deciboard" exists');
    expect(first.out()).toContain('Then: deciboard open <round.json> --public-url https://decide.example.com --port 4747');
  });

  it('R2: with --login the browser step is run and waited for, and the same call finishes the setup', async () => {
    const e = env({ cert: false });
    expect((await run(['tunnel', 'setup', '--hostname', 'decide.example.com', '--login'], e.io)).code).toBe(0);
  });

  it('R3: a failure exits 1 (not 7); --json gives the steps for a program', async () => {
    const e = env({ cert: true, dns: 'fail' });
    const result = await run(['tunnel', 'setup', '--hostname', 'decide.example.com', '--json'], e.io);
    expect(result.code).toBe(1);
    const report = JSON.parse(e.out());
    expect(report.ready).toBe(false);
    expect(report.steps.at(-1)).toMatchObject({ id: 'dns', state: 'failed' });
  });

  it('R4: status, start and stop tell the truth; start before setup is refused', async () => {
    const e = env({ cert: true });
    expect((await run(['tunnel', 'start'], e.io)).code).toBe(1);
    expect(e.err()).toContain('not set up');
    await run(['tunnel', 'setup', '--hostname', 'decide.example.com'], e.io);
    expect((await run(['tunnel', 'start'], e.io)).code).toBe(0);
    expect(e.proc.spawned).toHaveLength(1);
    const status = env({ cert: true });
    await run(['tunnel', 'setup', '--hostname', 'decide.example.com'], status.io);
    await run(['tunnel', 'status'], status.io);
    expect(status.out()).toContain('Set up for https://decide.example.com (port 4747).');
    expect(status.out()).toContain('Does not run.');
    expect((await run(['tunnel', 'stop'], e.io)).code).toBe(0);
    expect(e.out()).toContain('Stopped the tunnel');
  });
});
