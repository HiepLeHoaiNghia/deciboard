// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { bwrapArgs, wrapBwrap } from './bwrap';

describe('Linux containment via bubblewrap (bwrap)', () => {
  it('BW1: constructs bwrap arguments denying specified paths with tmpfs and re-binding allowed paths', () => {
    const args = bwrapArgs(['/secret'], { hide: ['/base'], allowed: ['/base/mine'] });
    expect(args).toContain('--ro-bind');
    expect(args).toContain('--tmpfs');
    expect(args).toContain('/secret');
    expect(args).toContain('/base');
    const bindIdx = args.indexOf('--bind');
    expect(bindIdx).toBeGreaterThan(-1);
    expect(args[bindIdx + 1]).toBe('/base/mine');
  });

  it('BW2: wraps command with bwrap', () => {
    const wrapped = wrapBwrap({ command: 'node', args: ['script.js'], env: { A: '1' } }, ['--tmpfs', '/secret']);
    expect(wrapped.command).toBe('bwrap');
    expect(wrapped.args).toEqual(['--tmpfs', '/secret', '--', 'node', 'script.js']);
    expect(wrapped.env).toEqual({ A: '1' });
  });
});
