// living-docs-exempt — spec only.
import { describe, expect, it } from 'vitest';

import { tunnelWarnings } from './public-origins';

const page = new URL('http://127.0.0.1:3000/');

describe('tunnelWarnings', () => {
  it('W1: no public address, no warning', () => {
    expect(tunnelWarnings({}, { target: page, inject: true })).toEqual([]);
  });

  it('W2: the good set-up (one https tunnel, proxied page) is silent', () => {
    expect(tunnelWarnings({ publicOrigin: 'https://a.trycloudflare.com' }, { target: page, inject: true })).toEqual([]);
  });

  it('W3: a public address that is this machine, or plain http, is named', () => {
    expect(tunnelWarnings({ publicOrigin: 'http://localhost:4747' }, { inject: true }).join(' ')).toMatch(/this machine/);
    expect(tunnelWarnings({ publicOrigin: 'http://board.example.com' }, { inject: true }).join(' ')).toMatch(/plain http/);
  });

  it('W4: --no-inject with a local page is the blank frame, and says drop it', () => {
    const [warning] = tunnelWarnings({ publicOrigin: 'https://a.trycloudflare.com' }, { target: page, inject: false });
    expect(warning).toMatch(/blank/);
    expect(warning).toMatch(/Drop --no-inject/);
  });

  it('W5: a second tunnel is told which port it must reach', () => {
    const [warning] = tunnelWarnings({ publicOrigin: 'https://a.example.com', publicFrameOrigin: 'https://b.example.com' }, { target: page, inject: true });
    expect(warning).toMatch(/"Proxy:" port/);
  });
});
