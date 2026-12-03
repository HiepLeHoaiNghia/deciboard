import { resolvePublicOrigins } from '../host/public-origins';
import { injectCookiesFromFlags } from './inject-cookies';
import { type TargetHeaders, targetHeadersFromFlags } from './target-headers';

export type HostFlagInputs = {
  target?: string;
  publicUrl?: string;
  publicFrameUrl?: string;
  headerFlags: readonly string[];
  cookieFlags: readonly string[];
  injectCookieFlags: readonly string[];
  inject: boolean;
};

export type ResolvedHostFlags = {
  target?: string;
  targetHeaders?: TargetHeaders;
  injectCookies?: string[];
  publicUrl?: string;
  publicFrameUrl?: string;
};

/** The normalized http(s) address of `--target`, or the sentence that says what is wrong with it. */
function checkTarget(target: string): { href: string } | { problem: string } {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return { problem: `--target "${target}" is not a URL. Write it in full, for example http://localhost:6006/.` };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { problem: `--target must be an http or https URL, not ${url.protocol}` };
  }
  return { href: url.href };
}

/** Validates `--target`, `--header`, `--cookie`, `--inject-cookie`, `--public-url` and `--public-frame-url` together. */
export function resolveHostFlags(input: HostFlagInputs): { resolved: ResolvedHostFlags } | { problem: string } {
  let targetUrl: string | undefined;
  if (input.target) {
    const checked = checkTarget(input.target);
    if ('problem' in checked) return checked;
    targetUrl = checked.href;
  }
  const context = { target: Boolean(targetUrl), inject: input.inject };
  const sent = targetHeadersFromFlags(input.headerFlags, input.cookieFlags, context);
  if ('problem' in sent) return sent;
  const injected = injectCookiesFromFlags(input.injectCookieFlags, context);
  if ('problem' in injected) return injected;
  const pub = resolvePublicOrigins({ publicUrl: input.publicUrl, publicFrameUrl: input.publicFrameUrl }, context);
  if ('problem' in pub) return pub;
  return {
    resolved: {
      target: targetUrl,
      ...(sent.headers ? { targetHeaders: sent.headers } : {}),
      ...(injected.cookies ? { injectCookies: injected.cookies } : {}),
      ...(pub.origins.publicOrigin ? { publicUrl: pub.origins.publicOrigin } : {}),
      ...(pub.origins.publicFrameOrigin ? { publicFrameUrl: pub.origins.publicFrameOrigin } : {})
    }
  };
}
