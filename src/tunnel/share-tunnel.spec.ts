// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';

import { describe, expect, it, vi } from 'vitest';

import { freePort, startShareTunnel } from './share-tunnel';

/** A made-up tunnel process: what it prints, and when it ends. */
function fakeChild() {
  const child = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; killed: boolean; kill: ReturnType<typeof vi.fn> };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.killed = false;
  child.kill = vi.fn(() => {
    child.killed = true;
    return true;
  });
  return child;
}
const asSpawn = (child: ReturnType<typeof fakeChild>, seen: string[][] = []) => (command: string, args: string[]) => {
  seen.push([command, ...args]);
  return child as unknown as ChildProcess;
};

describe('the tunnel that gives the board a public address', () => {
  it('T1: with no command it is a cloudflared quick tunnel to the port, and the address is the trycloudflare one, not the links cloudflared also prints', async () => {
    const child = fakeChild();
    const seen: string[][] = [];
    const started = startShareTunnel({}, 4747, { spawn: asSpawn(child, seen) });
    child.stderr.emit('data', Buffer.from('Terms: https://www.cloudflare.com/website-terms/\nDocs https://developers.cloudflare.com/x\n'));
    child.stderr.emit('data', Buffer.from('|  https://essentially-emacs.trycloudflare.com  |\n'));
    const tunnel = await started;
    expect(tunnel).toMatchObject({ url: 'https://essentially-emacs.trycloudflare.com', port: 4747 });
    expect(seen).toEqual([['cloudflared', 'tunnel', '--protocol', 'http2', '--no-autoupdate', '--url', 'http://127.0.0.1:4747']]);
  });

  it('T1b: when cloudflared cannot reach Cloudflare it names api.trycloudflare.com in its error: that is not the tunnel; the person is told what is wrong, and what cloudflared said is kept under it', async () => {
    const child = fakeChild();
    const started = startShareTunnel({}, 4747, { spawn: asSpawn(child) });
    child.stderr.emit('data', Buffer.from('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": tls: failed to verify certificate: x509: certificate signed by unknown authority\n'));
    child.emit('exit', 1);
    const result = await started;
    if (!('problem' in result)) throw new Error('the api address was taken for the tunnel');
    expect(result.problem).toContain('no root certificates');
    expect(result.problem).toContain('x509');
  });

  it('T1c: a 429 from Cloudflare says so in plain words; a command the person wrote is never explained, only shown what it printed', async () => {
    const limited = fakeChild();
    const first = startShareTunnel({}, 4747, { spawn: asSpawn(limited) });
    limited.stderr.emit('data', Buffer.from('quick tunnel provisioning failed with status 429: [10000] Tunnelstore request failed\n'));
    limited.emit('exit', 1);
    const result = await first;
    if (!('problem' in result)) throw new Error('a failed tunnel was taken for a working one');
    expect(result.problem).toMatch(/limiting quick tunnels from your network address/);
    expect(result.problem).toContain('--share-cmd');
    expect(result.problem).toContain('status 429');
    const own = fakeChild();
    const second = startShareTunnel({ command: 'mytunnel {port}' }, 4747, { spawn: asSpawn(own) });
    own.stderr.emit('data', Buffer.from('error 429 from my relay\n'));
    own.emit('exit', 1);
    const other = await second;
    if (!('problem' in other)) throw new Error('a failed tunnel was taken for a working one');
    expect(other.problem).not.toMatch(/Cloudflare is limiting/);
    expect(other.problem).toContain('error 429 from my relay');
  });

  it('T2: with a command it runs that command with {port} filled in through the shell of the machine, takes the first https address it prints, and any vendor will do', async () => {
    for (const [platform, shell] of [['linux', ['sh', '-c']], ['darwin', ['sh', '-c']], ['win32', ['cmd', '/c']]] as const) {
      const child = fakeChild();
      const seen: string[][] = [];
      const started = startShareTunnel({ command: 'ssh -R 80:127.0.0.1:{port} nokey@localhost.run' }, 4800, { spawn: asSpawn(child, seen), platform });
      child.stdout.emit('data', Buffer.from('tunneled with tls termination, https://abc123.lhr.life\n'));
      expect(await started).toMatchObject({ url: 'https://abc123.lhr.life', port: 4800 });
      expect(seen, platform).toEqual([[...shell, 'ssh -R 80:127.0.0.1:4800 nokey@localhost.run']]);
    }
  });

  it('T2b: the default tunnel runs the cloudflared it was given (deciboard\'s own copy), not the one on the PATH', async () => {
    const child = fakeChild();
    const seen: string[][] = [];
    const started = startShareTunnel({}, 4747, { spawn: asSpawn(child, seen), program: '/home/p/.deciboard/bin/cloudflared' });
    child.stderr.emit('data', Buffer.from('https://a-b.trycloudflare.com'));
    await started;
    expect(seen[0][0]).toBe('/home/p/.deciboard/bin/cloudflared');
  });

  it('T3: --share-match picks the address among other https links the command prints', async () => {
    const child = fakeChild();
    const started = startShareTunnel({ command: 'mytunnel {port}', match: String.raw`https://\S+\.example\.net` }, 4747, { spawn: asSpawn(child) });
    child.stdout.emit('data', Buffer.from('docs https://docs.vendor.io and your address https://me.example.net ok\n'));
    expect(await started).toMatchObject({ url: 'https://me.example.net' });
  });

  it('T4: an address over plain http is refused (the token of a link would cross the internet in the clear) and the tunnel is stopped', async () => {
    const child = fakeChild();
    const started = startShareTunnel({ command: 'mytunnel', match: String.raw`http://\S+` }, 4747, { spawn: asSpawn(child) });
    child.stdout.emit('data', Buffer.from('http://relay.example.net:8080 \n'));
    const result = await started;
    expect('problem' in result && result.problem).toContain('not an https address');
    expect(child.kill).toHaveBeenCalled();
  });

  it('T5: a tool that is not installed, one that ends first, and one that never prints an address each say so, with what it printed', async () => {
    const missing = fakeChild();
    const first = startShareTunnel({}, 4747, { spawn: asSpawn(missing) });
    missing.emit('error', Object.assign(new Error('spawn cloudflared ENOENT'), { code: 'ENOENT' }));
    const gone = await first;
    expect('problem' in gone && gone.problem).toMatch(/cloudflared is not installed.*--share-cmd/);

    const ended = fakeChild();
    const second = startShareTunnel({ command: 'bad' }, 4747, { spawn: asSpawn(ended) });
    ended.stderr.emit('data', Buffer.from('permission denied (publickey)'));
    ended.emit('exit', 255);
    const early = await second;
    expect('problem' in early && early.problem).toMatch(/ended \(code 255\).*permission denied/s);

    const silent = fakeChild();
    const third = await startShareTunnel({ command: 'quiet' }, 4747, { spawn: asSpawn(silent), timeoutMs: 30 });
    expect('problem' in third && third.problem).toMatch(/No public address/);
    expect(silent.kill).toHaveBeenCalled();
  });

  it('T6: a bad --share-match is said, and stop ends the process', async () => {
    expect(await startShareTunnel({ command: 'x', match: '(' }, 4747, { spawn: asSpawn(fakeChild()) })).toEqual({ problem: '--share-match "(" is not a regular expression.' });
    const child = fakeChild();
    const started = startShareTunnel({}, 4747, { spawn: asSpawn(child) });
    child.stderr.emit('data', Buffer.from('https://a-b.trycloudflare.com'));
    const tunnel = await started;
    if ('problem' in tunnel) throw new Error(tunnel.problem);
    tunnel.stop();
    expect(child.kill).toHaveBeenCalledWith('SIGTERM');
  });

  it('T7: freePort gives a port that is free now', async () => {
    const port = await freePort();
    expect(port).toBeGreaterThan(1023);
  });

  it('T8: when the terminal closes (SIGHUP) the tunnel is stopped before the board dies, and the signal is passed on', async () => {
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    try {
      process.removeAllListeners('SIGHUP');
      const child = fakeChild();
      const started = startShareTunnel({}, 4747, { spawn: asSpawn(child) });
      child.stderr.emit('data', Buffer.from('https://c-d.trycloudflare.com'));
      await started;
      process.emit('SIGHUP');
      expect(child.kill).toHaveBeenCalledWith('SIGTERM');
      expect(kill).toHaveBeenCalledWith(process.pid, 'SIGHUP');
    } finally {
      kill.mockRestore();
    }
  });
});
