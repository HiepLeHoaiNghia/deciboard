// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { cookiesFor, rememberCookies } from './cookie-jar';
import { upstreamHeaders } from './proxy';

// The browser sends the proxy every cookie of 127.0.0.1, whatever local service set it: they are not for a site on another machine.

const browser = 'sid=local-app; theme=dark; token=mine';

describe('cookies the browser holds for 127.0.0.1', () => {
  it('K1: a target on this machine gets them all', () => {
    for (const address of ['http://localhost:3000/', 'http://127.0.0.1:3000/', 'http://[::1]:3000/', 'http://app.localhost:3000/']) {
      expect(cookiesFor(new URL(address), browser), address).toBe(browser);
    }
  });

  it('K2: a target on another machine gets none at first, and later only the ones it set itself', () => {
    const staging = new URL('https://staging.acme.example/app');
    expect(cookiesFor(staging, browser)).toBeUndefined();
    rememberCookies(staging, ['token=abc; Path=/; HttpOnly', 'other=1; Secure']);
    expect(cookiesFor(staging, browser)).toBe('token=mine');
    expect(cookiesFor(staging, undefined)).toBeUndefined();
  });

  it('K3: what one target set is not sent to another', () => {
    const first = new URL('https://one.example/');
    const second = new URL('https://two.example/');
    rememberCookies(first, ['theme=x']);
    expect(cookiesFor(second, browser)).toBeUndefined();
  });

  it('K4: the cookie the person gave goes alone for a remote target, and before the browser\'s own for a local one', () => {
    const remote = new URL('https://staging.acme.example/');
    expect(upstreamHeaders({ cookie: browser }, remote, { cookie: 'sid=dev' }).cookie).toBe('sid=dev');
    rememberCookies(remote, ['theme=set-by-target']);
    expect(upstreamHeaders({ cookie: browser }, remote, { cookie: 'sid=dev' }).cookie).toBe('sid=dev; theme=dark');
    expect(upstreamHeaders({ cookie: browser }, new URL('http://localhost:3000/'), { cookie: 'sid=dev' }).cookie).toBe(`sid=dev; ${browser}`);
    expect(upstreamHeaders({ cookie: browser }, remote, {}).cookie).toBe('theme=dark');
    expect(upstreamHeaders({ cookie: 'a=1' }, new URL('https://fresh.example/'), {}).cookie).toBeUndefined();
  });
});
