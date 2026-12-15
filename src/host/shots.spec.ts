// living-docs-exempt — spec only; docs/page-device.md describes the pictures. plan-exempt — issue 39
// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { serveShot, shotsDirOf } from './shots';

const respond = () => {
  const seen: { status?: number; type?: string; body?: string | Buffer } = {};
  const res = {
    writeHead: (status: number, headers: Record<string, string>) => {
      seen.status = status;
      seen.type = headers['content-type'];
    },
    end: (body: string | Buffer) => {
      seen.body = body;
    }
  } as unknown as ServerResponse;
  return { res, seen };
};

describe('the pictures of a round', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deciboard-shots-'));
  const roundPath = join(dir, 'r.round.json');
  mkdirSync(shotsDirOf(roundPath));
  writeFileSync(join(shotsDirOf(roundPath), 'UI-1--a.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  writeFileSync(join(shotsDirOf(roundPath), 'notes.txt'), 'x');
  writeFileSync(roundPath, '{}');

  it('P1: the folder is next to the round file, round.json becoming round.shots', () => {
    expect(shotsDirOf('/a/r.round.json')).toBe('/a/r.round.shots');
    expect(shotsDirOf('/a/r.JSON')).toBe('/a/r.shots');
  });

  it('P2: a picture that shoot wrote is served as image/png', async () => {
    const { res, seen } = respond();
    await serveShot(res, roundPath, 'UI-1--a.png');
    expect(seen.status).toBe(200);
    expect(seen.type).toBe('image/png');
    expect(Buffer.isBuffer(seen.body) && seen.body.length).toBe(4);
  });

  it('P3: anything else is a 404: another kind of file, a missing file, a path out of the folder, an odd name', async () => {
    for (const name of ['notes.txt', 'missing.png', '../r.round.json', '..%2fr.round.json', '../../etc/passwd', '.hidden.png', 'a/b.png', '']) {
      const { res, seen } = respond();
      await serveShot(res, roundPath, name);
      expect(seen.status, name).toBe(404);
    }
  });
});
