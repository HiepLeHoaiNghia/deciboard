import { describe, expect, it } from 'vitest';

import { injectScript, isHtml, rewriteLocation, stripFraming } from './inject';

const TAG = '<script src="/__rb/review-board-page.js"></script>';

describe('injectScript', () => {
  it('puts the script before the closing body tag, once', () => {
    expect(injectScript('<html><body><p>x</p></body></html>', '/__rb/review-board-page.js')).toBe(
      `<html><body><p>x</p>${TAG}</body></html>`
    );
  });

  it('uses the last closing body tag, whatever its case, and ignores one inside a script string', () => {
    const html = '<body><script>var s = "</body>";</script></BODY>';
    const out = injectScript(html, '/__rb/review-board-page.js');
    expect(out.endsWith(`${TAG}</BODY>`)).toBe(true);
    expect(out.split(TAG)).toHaveLength(2);
  });

  it('appends the script when the page has no closing body tag', () => {
    expect(injectScript('<p>no body tag</p>', '/__rb/review-board-page.js')).toBe(`<p>no body tag</p>${TAG}`);
  });

  it('does not inject twice', () => {
    const once = injectScript('<body></body>', '/__rb/review-board-page.js');
    expect(injectScript(once, '/__rb/review-board-page.js')).toBe(once);
  });
});

describe('isHtml', () => {
  it('is true for html content types only', () => {
    expect(isHtml('text/html; charset=utf-8')).toBe(true);
    expect(isHtml('TEXT/HTML')).toBe(true);
    expect(isHtml('application/xhtml+xml')).toBe(true);
    expect(isHtml('text/css')).toBe(false);
    expect(isHtml('application/json')).toBe(false);
    expect(isHtml(undefined)).toBe(false);
  });
});

describe('stripFraming', () => {
  it('removes x-frame-options and only the frame-ancestors directive of a CSP', () => {
    const out = stripFraming({
      'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'self'; frame-ancestors 'none'; img-src data:",
      'content-type': 'text/html'
    });
    expect(out['x-frame-options']).toBeUndefined();
    expect(out['content-security-policy']).toBe("default-src 'self'; img-src data:");
    expect(out['content-type']).toBe('text/html');
  });

  it('drops a CSP that held only frame-ancestors, and every case of the header names', () => {
    const out = stripFraming({ 'Content-Security-Policy': "frame-ancestors 'self'", 'X-Frame-Options': 'SAMEORIGIN' });
    expect(Object.keys(out)).toEqual([]);
  });

  it('removes Domain from a cookie so it stays on the host that serves the board', () => {
    const out = stripFraming({ 'set-cookie': ['a=1; Domain=localhost; Path=/', 'b=2'] });
    expect(out['set-cookie']).toEqual(['a=1; Path=/', 'b=2']);
  });
});

describe('rewriteLocation', () => {
  const origin = 'http://localhost:6006';
  it('turns a redirect to the target into a path of the host', () => {
    expect(rewriteLocation('http://localhost:6006/a/b?x=1#h', origin)).toBe('/a/b?x=1#h');
    expect(rewriteLocation('http://localhost:6006', origin)).toBe('/');
    expect(rewriteLocation('http://localhost:6006?x=1', origin)).toBe('/?x=1');
    expect(rewriteLocation('http://localhost:6006#top', origin)).toBe('/#top');
  });
  it('keeps a path as it is and another site absolute', () => {
    expect(rewriteLocation('/login', origin)).toBe('/login');
    expect(rewriteLocation('next.html', origin)).toBe('next.html');
    expect(rewriteLocation('https://example.org/x', origin)).toBe('https://example.org/x');
    expect(rewriteLocation('http://localhost:60060/x', origin)).toBe('http://localhost:60060/x');
  });
});
