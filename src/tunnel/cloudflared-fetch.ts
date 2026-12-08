// plan: projects/deciboard/plans/tunnel-setup (P8). living-docs-exempt — this repo has no docs/features; README and docs/sharing.md are updated in the same change.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

/**
 * The cloudflared that deciboard downloads when the person has none: one pinned release, from Cloudflare's own GitHub releases, checked
 * against a sha256 that is written here. Nothing is run that does not match: a file that differs by one byte is thrown away.
 *
 * To move to a newer release: change the version and take the five hashes from the files themselves (`shasum -a 256` of each download),
 * and compare them with `gh api repos/cloudflare/cloudflared/releases/latest` (the `digest` of each asset). The checksum list in the
 * release notes was out of date for the macOS files of 2026.12.0, so the notes alone are not a source.
 */
export const CLOUDFLARED_VERSION = '2026.12.0';
const BASE = `https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/`;

export type Asset = { name: string; sha256: string; /** The file is a .tgz that holds the program; otherwise the file is the program. */ tgz: boolean; size: number };

/** Keyed by `process.platform-process.arch`. Other machines (32-bit, BSD) get a page to read instead. */
const ASSETS: Record<string, Asset> = {
  'linux-x64': { name: 'cloudflared-linux-amd64', sha256: '55a73f40dfac9bee4a3bde83d8e8ff9364ba35816c4921adca949dc4fb9ba3ef', tgz: false, size: 40_420_102 },
  'linux-arm64': { name: 'cloudflared-linux-arm64', sha256: '113022beb797eb4bb1fa4a32f451aac7ea013dbfad1a55ee22b59c424bf2d373', tgz: false, size: 37_846_263 },
  'darwin-x64': { name: 'cloudflared-darwin-amd64.tgz', sha256: '09d1bf18ac1659e14d008e4111be2e312b0227173ace39f96219c8e1fa3bf5a7', tgz: true, size: 21_901_409 },
  'darwin-arm64': { name: 'cloudflared-darwin-arm64.tgz', sha256: '898c3fbb9660b56c1badc03e9cb978e9c503c206dc9ce611126da681de726d60', tgz: true, size: 19_979_778 },
  'win32-x64': { name: 'cloudflared-windows-amd64.exe', sha256: 'd0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba', tgz: false, size: 55_584_112 }
};

export const assetFor = (platform: string, arch: string): Asset | undefined => ASSETS[`${platform}-${arch}`];
export const assetUrl = (asset: Asset): string => `${BASE}${asset.name}`;
export const megabytes = (asset: Asset): number => Math.round(asset.size / 1_000_000);
/** Where deciboard keeps its own copy: `<binDir>/cloudflared`, with `.exe` on Windows. */
export const localProgram = (binDir: string, platform: string): string => join(binDir, platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');

export const sha256Of = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

/** The bytes of one file from a (gzipped) tar: names are matched without a leading `./`. Only regular files; nothing is ever written from the archive's own paths. */
export function fileFromTgz(tgz: Buffer, wanted: string): Buffer | undefined {
  const tar = gunzipSync(tgz);
  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) return undefined;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '').replace(/^\.\//, '');
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/s, '').trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 48);
    const start = at + 512;
    if (name === wanted && (type === '0' || type === '\0')) return tar.subarray(start, start + size);
    at = start + Math.ceil(size / 512) * 512;
  }
  return undefined;
}

export interface FetchEnv {
  platform: string;
  arch: string;
  /** Where the copy goes. */
  binDir: string;
  /** The bytes at an https address (redirects followed); rejects on a network error or a status that is not 200. */
  download: (url: string) => Promise<Buffer>;
  /** Makes the folder, writes the file, and makes it runnable. */
  install: (path: string, data: Buffer) => Promise<void>;
}

/** Downloads, checks and installs the pinned cloudflared; answers where it is, or why it did not. `asset` is the pinned one for this machine (a test gives its own). */
export async function fetchCloudflared(env: FetchEnv, asset: Asset | undefined = assetFor(env.platform, env.arch)): Promise<{ program: string } | { problem: string }> {
  if (!asset) return { problem: `There is no cloudflared download for ${env.platform}/${env.arch} in deciboard.` };
  let bytes: Buffer;
  try {
    bytes = await env.download(assetUrl(asset));
  } catch (error) {
    return { problem: `Could not download ${assetUrl(asset)}: ${error instanceof Error ? error.message : String(error)}` };
  }
  const got = sha256Of(bytes);
  if (got !== asset.sha256) return { problem: `The download of ${asset.name} is not the file deciboard expects (sha256 ${got.slice(0, 12)}…, expected ${asset.sha256.slice(0, 12)}…). It was not installed.` };
  const program = asset.tgz ? fileFromTgz(bytes, 'cloudflared') : bytes;
  if (!program || program.length === 0) return { problem: `${asset.name} has no cloudflared inside. It was not installed.` };
  const path = localProgram(env.binDir, env.platform);
  try {
    await env.install(path, program);
  } catch (error) {
    return { problem: `Could not write ${path}: ${error instanceof Error ? error.message : String(error)}` };
  }
  return { program: path };
}
