// @vitest-environment node
// living-docs-exempt — spec only; README and docs/sharing.md are updated in the same change.
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { describe, expect, it, vi } from 'vitest';

import { type Asset, assetFor, assetUrl, CLOUDFLARED_VERSION, fetchCloudflared, fileFromTgz, localProgram, sha256Of } from './cloudflared-fetch';

/** A one-file tar.gz, written by hand (512-byte header, the file, padding, two empty blocks). */
function tgzOf(name: string, content: Buffer): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0, 'utf8');
  header.write('0000755\0', 100);
  header.write(`${content.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write('0', 156);
  const body = Buffer.concat([content, Buffer.alloc((512 - (content.length % 512)) % 512)]);
  return gzipSync(Buffer.concat([header, body, Buffer.alloc(1024)]));
}

const assetOf = (data: Buffer, tgz = false): Asset => ({ name: tgz ? 'fake.tgz' : 'fake', sha256: sha256Of(data), tgz, size: data.length });
const envFor = (data: Buffer | Error, platform = 'linux') => {
  const installed: { path: string; data: Buffer }[] = [];
  return {
    installed,
    env: {
      platform,
      arch: 'x64',
      binDir: '/home/p/.deciboard/bin',
      download: vi.fn(async () => {
        if (data instanceof Error) throw data;
        return data;
      }),
      install: vi.fn(async (path: string, bytes: Buffer) => void installed.push({ path, data: bytes }))
    }
  };
};

describe('the pinned downloads', () => {
  it('F1: five machines have a download from Cloudflare\'s own release of the pinned version; others get none', () => {
    for (const key of [['linux', 'x64'], ['linux', 'arm64'], ['darwin', 'x64'], ['darwin', 'arm64'], ['win32', 'x64']]) {
      const asset = assetFor(key[0], key[1]);
      expect(asset, key.join('-')).toBeDefined();
      expect(asset!.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(assetUrl(asset!)).toBe(`https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/${asset!.name}`);
    }
    expect(assetFor('linux', 'ia32')).toBeUndefined();
    expect(assetFor('freebsd', 'x64')).toBeUndefined();
  });

  it('F2: the program lands in deciboard\'s own folder, with .exe on Windows', () => {
    expect(localProgram('/b', 'linux')).toBe(['/b', 'cloudflared'].join(process.platform === 'win32' ? '\\' : '/'));
    expect(localProgram('/b', 'win32')).toMatch(/cloudflared\.exe$/);
  });
});

describe('reading a tar.gz', () => {
  it('T1: the file is found with or without ./ in front, and a missing one is undefined', () => {
    const data = Buffer.from('program bytes'.repeat(100));
    expect(fileFromTgz(tgzOf('cloudflared', data), 'cloudflared')?.equals(data)).toBe(true);
    expect(fileFromTgz(tgzOf('./cloudflared', data), 'cloudflared')?.equals(data)).toBe(true);
    expect(fileFromTgz(tgzOf('other', data), 'cloudflared')).toBeUndefined();
  });

  it('T2: the real macOS download, when it is on this machine, matches its pinned hash and holds a program (otherwise skipped)', () => {
    const file = '/tmp/cfdl/cloudflared-darwin-arm64.tgz';
    if (!existsSync(file)) return;
    const bytes = readFileSync(file);
    expect(sha256Of(bytes)).toBe(assetFor('darwin', 'arm64')!.sha256);
    expect(fileFromTgz(bytes, 'cloudflared')!.length).toBeGreaterThan(1_000_000);
  });
});

describe('download, check, install', () => {
  it('D1: a file that matches is installed where deciboard keeps its own copy', async () => {
    const data = Buffer.from('#!/bin/sh\necho ok\n');
    const { env, installed } = envFor(data);
    const result = await fetchCloudflared(env, assetOf(data));
    expect(result).toEqual({ program: localProgram(env.binDir, 'linux') });
    expect(installed).toHaveLength(1);
    expect(installed[0].data.equals(data)).toBe(true);
  });

  it('D2: a tgz is opened and only the program inside is installed', async () => {
    const program = Buffer.from('the program');
    const tgz = tgzOf('cloudflared', program);
    const { env, installed } = envFor(tgz, 'darwin');
    expect(await fetchCloudflared(env, assetOf(tgz, true))).toEqual({ program: localProgram(env.binDir, 'darwin') });
    expect(installed[0].data.equals(program)).toBe(true);
  });

  it('D3: one byte different: nothing is written, and the message says it is not the expected file', async () => {
    const good = Buffer.from('the real program');
    const { env, installed } = envFor(Buffer.from('the real programX'));
    const result = await fetchCloudflared(env, assetOf(good));
    expect('problem' in result && result.problem).toMatch(/not the file deciboard expects.*was not installed/s);
    expect(installed).toEqual([]);
    expect(env.install).not.toHaveBeenCalled();
  });

  it('D4: a network error, an archive with no program, a write that fails, and a machine with no download each say so and install nothing', async () => {
    const failed = await fetchCloudflared(envFor(new Error('getaddrinfo ENOTFOUND github.com')).env, assetOf(Buffer.from('x')));
    expect('problem' in failed && failed.problem).toMatch(/Could not download .*ENOTFOUND/);
    const empty = tgzOf('something-else', Buffer.from('x'));
    const none = envFor(empty, 'darwin');
    expect('problem' in (await fetchCloudflared(none.env, assetOf(empty, true)))).toBe(true);
    expect(none.installed).toEqual([]);
    const data = Buffer.from('x');
    const broken = envFor(data);
    broken.env.install.mockRejectedValueOnce(new Error('EACCES'));
    expect(await fetchCloudflared(broken.env, assetOf(data))).toMatchObject({ problem: expect.stringContaining('EACCES') });
    expect(await fetchCloudflared({ ...envFor(data).env, arch: 'ia32' })).toMatchObject({ problem: expect.stringContaining('no cloudflared download') });
  });
});
