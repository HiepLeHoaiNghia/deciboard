import { type PanelToPage, toPage } from '../core/messages';

/** The origin the frame's page has: the board's own for a path (the proxy), the URL's for an absolute address (`--no-inject`). */
export function originOf(target: string): string {
  try {
    return new URL(target, window.location.href).origin;
  } catch {
    return window.location.origin;
  }
}

/** Sends each message to the page in the frame, to that origin only. A frame that is not there yet takes none. */
export function sendToPage(frame: HTMLIFrameElement | null, origin: string, messages: PanelToPage[]): void {
  const page = frame?.contentWindow;
  if (page) {
    for (const message of messages) {
      page.postMessage(toPage(message), origin);
    }
  }
}

/** The query string of an address (`?view=x`), what `navigate` returns the page to when a preview state is taken away. */
export const searchOf = (target: string): string => {
  try {
    return new URL(target, window.location.href).search;
  } catch {
    return '';
  }
};

const BASE = 'http://review-board.invalid';

/** The address to load in the frame for a path, query or full URL: resolved against the target (absolute or relative path). */
export function addressIn(target: string, address: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
    return new URL(address, target).href;
  }
  if (!target.trim()) {
    return address;
  }
  try {
    const resolved = new URL(address, new URL(target, BASE));
    return resolved.origin === BASE ? `${resolved.pathname}${resolved.search}${resolved.hash}` : resolved.href;
  } catch {
    return address;
  }
}
