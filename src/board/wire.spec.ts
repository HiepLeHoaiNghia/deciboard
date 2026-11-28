import { describe, expect, it } from 'vitest';

import { addressIn } from './wire';

describe('addressIn', () => {
  it('a path target (inject mode: the proxy) loads the address as it is', () => {
    expect(addressIn('/ui/work/index.html?state=default', '/ui/work/index.html?state=thread')).toBe(
      '/ui/work/index.html?state=thread'
    );
  });

  it('an absolute target (--no-inject) loads the address on the origin of the target, not on the board', () => {
    expect(addressIn('http://127.0.0.1:5173/app/index.html?a=1', '/app/index.html?a=2')).toBe(
      'http://127.0.0.1:5173/app/index.html?a=2'
    );
    expect(addressIn('https://example.test/x', '/y?z=1')).toBe('https://example.test/y?z=1');
  });
});
