// living-docs-exempt — spec only; issue #43.
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { renameWithRetry } from './rename-retry';

const failure = (code: string) => Object.assign(new Error(`${code}: operation not permitted, rename`), { code });

describe('renaming over a file that is busy', () => {
  it('R1: a busy target (EPERM, EBUSY, EACCES) is tried again after a growing wait, and the rename that succeeds ends it', async () => {
    const rename = vi.fn().mockRejectedValueOnce(failure('EPERM')).mockRejectedValueOnce(failure('EBUSY')).mockRejectedValueOnce(failure('EACCES')).mockResolvedValue(undefined);
    const wait = vi.fn().mockResolvedValue(undefined);
    await renameWithRetry('a.tmp', 'a.json', { rename, wait });
    expect(rename).toHaveBeenCalledTimes(4);
    expect(wait.mock.calls.map((call) => call[0])).toEqual([20, 40, 60]);
  });

  it('R2: any other error is thrown at once, without a wait', async () => {
    const rename = vi.fn().mockRejectedValue(failure('ENOENT'));
    const wait = vi.fn();
    await expect(renameWithRetry('a.tmp', 'a.json', { rename, wait })).rejects.toMatchObject({ code: 'ENOENT' });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });

  it('R3: a target that stays busy is tried eight times in all, then the last error is thrown as it is', async () => {
    const rename = vi.fn().mockRejectedValue(failure('EPERM'));
    const wait = vi.fn().mockResolvedValue(undefined);
    await expect(renameWithRetry('a.tmp', 'a.json', { rename, wait })).rejects.toMatchObject({ code: 'EPERM' });
    expect(rename).toHaveBeenCalledTimes(8);
    expect(wait).toHaveBeenCalledTimes(7);
  });

  it('R4: an error with no code (not a file system error) is not tried again', async () => {
    const rename = vi.fn().mockRejectedValue(new Error('boom'));
    await expect(renameWithRetry('a.tmp', 'a.json', { rename, wait: vi.fn() })).rejects.toThrow('boom');
    expect(rename).toHaveBeenCalledTimes(1);
  });
});
