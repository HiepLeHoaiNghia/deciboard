// living-docs-exempt — spec only; docs/page-device.md describes shoot. plan-exempt — issue 39
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseArgs } from './args';

describe('deciboard shoot arguments', () => {
  it('V1: the round, --target and --device; --write is a switch; headers and cookies go with the target', () => {
    expect(parseArgs(['shoot', 'r.json', '--target', 'http://localhost:3000', '--device', 'iPhone 13', '--write', '--cookie', 'sid=1'])).toMatchObject({
      kind: 'shoot',
      round: 'r.json',
      target: 'http://localhost:3000/',
      device: 'iPhone 13',
      write: true,
      targetHeaders: { cookie: 'sid=1' }
    });
    expect(parseArgs(['shoot', 'r.json', '--target=http://localhost:3000', '--device=Pixel 5'])).toMatchObject({ kind: 'shoot', write: false, device: 'Pixel 5' });
  });

  it('V2: a missing round, target or device, an extra file, an unknown option and a target that is not http are refused with the usage', () => {
    for (const argv of [
      ['shoot', '--target', 'http://x/', '--device', 'Pixel 5'],
      ['shoot', 'r.json', '--device', 'Pixel 5'],
      ['shoot', 'r.json', '--target', 'http://x/'],
      ['shoot', 'a.json', 'b.json', '--target', 'http://x/', '--device', 'Pixel 5'],
      ['shoot', 'r.json', '--target', 'http://x/', '--device', 'Pixel 5', '--out', 'dir'],
      ['shoot', 'r.json', '--target', 'ftp://x/', '--device', 'Pixel 5']
    ]) {
      const parsed = parseArgs(argv);
      expect(parsed.kind, argv.join(' ')).toBe('error');
      expect(parsed.kind === 'error' && parsed.message).toContain('Usage: deciboard shoot');
    }
  });
});
