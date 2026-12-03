import type { IncomingHttpHeaders, OutgoingHttpHeaders } from 'node:http';

export const isHtml = (contentType: string | undefined): boolean =>
  /^(text\/html|application\/xhtml\+xml)/i.test(contentType ?? '');

/** The page script tag goes before the last `</body>` (the end of the page when there is none); a page that has it keeps one. */
export function injectScript(html: string, src: string): string {
  const tag = `<script src="${src}"></script>`;
  if (html.includes(tag)) {
    return html;
  }
  const at = html.toLowerCase().lastIndexOf('</body>');
  return at < 0 ? html + tag : html.slice(0, at) + tag + html.slice(at);
}

/**
 * The response headers the frame may carry: `x-frame-options` goes, and so does the `frame-ancestors` directive of a CSP (the rest of
 * the policy stays); a cookie loses its `Domain`, so it stays on the host that serves the board. With `ancestors` (the origins of the
 * board, separated by spaces) the page may be framed by those and by nobody else.
 */
export function stripFraming(headers: IncomingHttpHeaders, ancestors = ''): OutgoingHttpHeaders {
  const out: OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    const key = name.toLowerCase();
    if (value === undefined || key === 'x-frame-options') {
      continue;
    }
    if (key === 'content-security-policy' && typeof value === 'string') {
      const kept = value
        .split(';')
        .map((directive) => directive.trim())
        .filter((directive) => directive && !/^frame-ancestors(\s|$)/i.test(directive));
      if (kept.length > 0) {
        out[key] = kept.join('; ');
      }
    } else if (key === 'set-cookie' && Array.isArray(value)) {
      out[key] = value.map((cookie) => cookie.replace(/;\s*Domain=[^;]*/gi, ''));
    } else {
      out[key] = value;
    }
  }
  if (ancestors) {
    const policy = out['content-security-policy'];
    out['content-security-policy'] = `${typeof policy === 'string' ? `${policy}; ` : ''}frame-ancestors ${ancestors}`;
  }
  return out;
}

/** A redirect to the target itself becomes a path of the host; a path or another site is left as it is. */
export function rewriteLocation(location: string, targetOrigin: string): string {
  if (location === targetOrigin) return '/';
  if (location.startsWith(`${targetOrigin}/`)) return location.slice(targetOrigin.length);
  if (location.startsWith(`${targetOrigin}?`) || location.startsWith(`${targetOrigin}#`)) {
    return `/${location.slice(targetOrigin.length)}`;
  }
  return location;
}
