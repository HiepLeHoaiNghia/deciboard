// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { type FakeStart, fakeProcess, fakeTunnel, inHome, TUNNEL_ID } from './fake-machine';
import { startTunnel, stopTunnel, tunnelState } from './tunnel-run';
import { CONFIG_MARK, cleanHostname, paths, savedTunnel, setupTunnel } from './tunnel-setup';

const ID = TUNNEL_ID;
const fake = (start: FakeStart = {}) => {
  const f = fakeTunnel(start);
  return { m: f.machine, files: f.files, asked: f.asked, opts: f.opts };
};
const last = (r: Awaited<ReturnType<typeof setupTunnel>>) => r.steps.at(-1)!;

describe('the host name', () => {
  it('H1: a scheme, a path and capitals are taken off; a name that is not one is refused', () => {
    expect(cleanHostname('https://Decide.Example.com/path')).toBe('decide.example.com');
    for (const bad of ['', 'localhost', 'decide', 'a b.example.com', '-x.example.com', 'x.example.c']) expect(cleanHostname(bad), bad).toBeUndefined();
  });
});

describe('tunnel setup stops where only a person can go on, and goes on when run again', () => {
  it('S1: without cloudflared it says how to install it and does nothing else', async () => {
    const { m, asked } = fake({ installed: false });
    const report = await setupTunnel(m, { hostname: 'decide.example.com' });
    expect(last(report)).toMatchObject({ id: 'install', state: 'needs-human', command: 'brew install cloudflared' });
    expect(report.ready).toBe(false);
    expect(report.next).toContain('brew install cloudflared');
    expect(asked).toEqual(['--version']);
  });

  it('S2: not logged in: it stops and names the login; with login on it opens the browser step, waits and goes on', async () => {
    const stopped = await setupTunnel(fake().m, { hostname: 'decide.example.com' });
    expect(last(stopped)).toMatchObject({ id: 'login', state: 'needs-human', command: 'cloudflared tunnel login' });
    const { m } = fake();
    expect((await setupTunnel(m, { hostname: 'decide.example.com', login: true })).ready).toBe(true);
    const late = await setupTunnel(fake({ loginWorks: false }).m, { hostname: 'decide.example.com', login: true, loginTimeoutMs: 60_000 });
    expect(last(late)).toMatchObject({ id: 'login', state: 'needs-human' });
    expect(late.next).toContain('Finish the login');
  });

  it('S3: no address yet: it asks for one (and says what is wrong with a bad one); nothing is created before', async () => {
    const { m, asked } = fake({ cert: true });
    const none = await setupTunnel(m);
    expect(last(none)).toMatchObject({ id: 'hostname', state: 'needs-input' });
    expect((await setupTunnel(m, { hostname: 'localhost' })).steps.at(-1)?.detail).toContain('"localhost" is not a host name');
    expect(asked.filter((line) => line.startsWith('tunnel'))).toEqual([]);
  });

  it('S4: with everything given it makes the tunnel, the DNS record and its own settings file, and is ready', async () => {
    const { m, files, asked } = fake({ cert: true });
    const report = await setupTunnel(m, { hostname: 'https://Decide.Example.com/', port: 4747 });
    expect(report.ready).toBe(true);
    expect(report.publicUrl).toBe('https://decide.example.com');
    expect(report.steps.map((step) => [step.id, step.state])).toEqual([['install', 'done'], ['login', 'done'], ['hostname', 'done'], ['tunnel', 'done'], ['dns', 'done'], ['config', 'done']]);
    expect(asked).toContain('tunnel create deciboard');
    expect(asked).toContain('tunnel route dns deciboard decide.example.com');
    const config = files.get(paths(m).config)!;
    expect(config.startsWith(CONFIG_MARK)).toBe(true);
    expect(config).toContain(`tunnel: ${ID}`);
    expect(config).toContain(`credentials-file: ${inHome('.cloudflared', `${ID}.json`)}`);
    expect(config).toContain('hostname: decide.example.com');
    expect(config).toContain('service: http://127.0.0.1:4747');
    expect(config).not.toContain('httpHostHeader');
    expect(JSON.parse(files.get(paths(m).settings)!)).toEqual({ hostname: 'decide.example.com', name: 'deciboard', port: 4747 });
  });

  it('S5: run again it creates nothing twice, and the saved address makes the second call need no input', async () => {
    const { m, asked } = fake({ cert: true });
    await setupTunnel(m, { hostname: 'decide.example.com' });
    asked.length = 0;
    const again = await setupTunnel(m);
    expect(again.ready).toBe(true);
    expect(asked).not.toContain('tunnel create deciboard');
  });

  it('S6: an existing DNS record is kept and the step says to check it; another DNS failure stops with its message', async () => {
    const kept = await setupTunnel(fake({ cert: true, dns: 'exists' }).m, { hostname: 'decide.example.com' });
    expect(kept.ready).toBe(true);
    expect(kept.steps.find((step) => step.id === 'dns')?.detail).toContain('check that it points to this tunnel');
    const failed = await setupTunnel(fake({ cert: true, dns: 'fail' }).m, { hostname: 'decide.example.com' });
    expect(last(failed)).toMatchObject({ id: 'dns', state: 'failed', detail: 'zone not found' });
    expect(failed.ready).toBe(false);
  });

  it('S7: a settings file that is not ours is never overwritten; a tunnel whose credentials are on another machine is the person\'s to fix', async () => {
    const mine = fake({ cert: true });
    mine.files.set(paths(mine.m).config, 'tunnel: someone-elses\n');
    const report = await setupTunnel(mine.m, { hostname: 'decide.example.com' });
    expect(last(report)).toMatchObject({ id: 'config', state: 'needs-human' });
    expect(mine.files.get(paths(mine.m).config)).toBe('tunnel: someone-elses\n');
    const away = fake({ cert: true, tunnel: true, credentials: false });
    expect(last(await setupTunnel(away.m, { hostname: 'decide.example.com' }))).toMatchObject({ id: 'tunnel', state: 'needs-human', command: 'cloudflared tunnel delete deciboard' });
  });
});

describe('running the tunnel', () => {
  const proc = (alive: Set<number>) => fakeProcess(alive);

  it('R1: start needs a set-up tunnel; it starts once, with its own settings file, and a second start does nothing', async () => {
    const { m } = fake({ cert: true });
    const p = proc(new Set());
    expect(startTunnel(m, p).ok).toBe(false);
    await setupTunnel(m, { hostname: 'decide.example.com' });
    const first = startTunnel(m, p);
    expect(first.ok).toBe(true);
    expect(p.spawned).toEqual([['tunnel', '--no-autoupdate', '--config', paths(m).config, 'run', 'deciboard']]);
    expect(startTunnel(m, p).say).toContain('already runs');
    expect(p.spawned).toHaveLength(1);
    expect(tunnelState(m, p)).toMatchObject({ configured: true, running: true, pid: 4242, hostname: 'decide.example.com' });
  });

  it('R2: stop ends it, and says so when it does not run', async () => {
    const { m } = fake({ cert: true });
    const alive = new Set<number>();
    const p = proc(alive);
    await setupTunnel(m, { hostname: 'decide.example.com' });
    startTunnel(m, p);
    expect(stopTunnel(m, p).say).toContain('Stopped');
    expect(alive.size).toBe(0);
    expect(stopTunnel(m, p).say).toBe('The tunnel does not run.');
  });
});

describe('the tunnel that was set up, for a reminder on the board', () => {
  it('V1: nothing before setup (or with the settings file gone); the address and port after', async () => {
    const { m, files } = fake({ cert: true });
    expect(savedTunnel(m)).toBeUndefined();
    await setupTunnel(m, { hostname: 'decide.example.com', port: 4800 });
    expect(savedTunnel(m)).toEqual({ hostname: 'decide.example.com', port: 4800 });
    files.delete(paths(m).config);
    expect(savedTunnel(m)).toBeUndefined();
  });
});
