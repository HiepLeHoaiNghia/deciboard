import { describe, expect, it } from 'vitest';

import { addressIn } from './wire';

describe('addressIn', () => {
  it('a path target (inject mode: the proxy) loads the address as it is', () => {
    expect(addressIn('/ui/work/index.html?state=default', '/ui/work/index.html?state=thread')).toBe(
      '/ui/work/index.html?state=thread'
    );
  });

  it('resolves query-only and relative preview paths against a path-only target (Mode B single-origin)', () => {
    expect(addressIn('/dashboard?tab=1', '?tab=2')).toBe('/dashboard?tab=2');
    expect(addressIn('/app/v1.html?a=1', 'v2.html')).toBe('/app/v2.html');
    expect(addressIn('/app/v1.html', 'v2.html?x=1#top')).toBe('/app/v2.html?x=1#top');
    expect(addressIn('/dashboard?tab=1', '#section')).toBe('/dashboard?tab=1#section');
    expect(addressIn('/dashboard', 'https://other.example/preview')).toBe('https://other.example/preview');
    expect(addressIn('', '/preview.html')).toBe('/preview.html');
  });

  it('an absolute target (--no-inject) loads the address on the origin of the target, not on the board', () => {
    expect(addressIn('http://127.0.0.1:5173/app/index.html?a=1', '/app/index.html?a=2')).toBe(
      'http://127.0.0.1:5173/app/index.html?a=2'
    );
    expect(addressIn('https://example.test/x', '/y?z=1')).toBe('https://example.test/y?z=1');
  });
});
