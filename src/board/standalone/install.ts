// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { Round } from '../../core/round-types';
import type { SaveBody } from '../save-file';

import { createStandaloneHost, type Keep } from './standalone-host';

const TEXT = {
  en: {
    open: 'This copy of the decision works with no internet and no account. Your choices stay in this browser. When you are done, press Submit on the board, then download your answers and send the file back to the person who sent you this page.',
    done: 'Submitted. Download your answers and send the file back to the person who sent you this page.',
    nothing: 'Nothing is answered yet.',
    download: 'Download my answers'
  },
  vi: {
    open: 'Bản sao này của quyết định chạy không cần internet và không cần tài khoản. Lựa chọn của bạn được giữ trong trình duyệt này. Làm xong, bấm Gửi trên bảng, rồi tải câu trả lời về và gửi tệp lại cho người đã gửi trang này cho bạn.',
    done: 'Đã gửi. Hãy tải câu trả lời về và gửi tệp lại cho người đã gửi trang này cho bạn.',
    nothing: 'Chưa trả lời gì.',
    download: 'Tải câu trả lời của tôi'
  }
} as const;

const STYLE = `.rbsa-bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;display:flex;gap:12px;align-items:center;justify-content:space-between;padding:8px 14px;background:var(--rb-surface);color:var(--rb-text);border-top:2px solid var(--rb-accent);font:13px/1.4 var(--rb-font,system-ui,sans-serif)}
.rbsa-bar span{flex:1}.rbsa-bar button{flex:none;padding:7px 14px;border:0;border-radius:var(--rb-radius,6px);background:var(--rb-accent);color:var(--rb-accent-text);font:600 13px var(--rb-font,system-ui,sans-serif);cursor:pointer}.rbsa-bar button:focus-visible{outline:2px solid var(--rb-text);outline-offset:2px}
#rb-app{box-sizing:border-box;max-height:calc(100vh - var(--rbsa-h,0px));max-height:calc(100dvh - var(--rbsa-h,0px))}body{padding-bottom:var(--rbsa-h,0px)}`; // dvh is the height that is visible with the browser's bars; vh is only the fallback. living-docs-exempt — issue #20

/** The browser's own storage for one round; in memory when it is refused (a private window, a locked-down browser). */
function keepFor(round: Round): Keep {
  const key = `deciboard:reply:${round.id}`;
  let memory: string | null = null;
  return {
    read: () => {
      try {
        return window.localStorage.getItem(key) ?? memory;
      } catch {
        return memory;
      }
    },
    write: (text) => {
      memory = text;
      try {
        window.localStorage.setItem(key, text);
      } catch {
        // kept in memory only
      }
    }
  };
}

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

/** When the page carries a round (`deciboard share --answerable`), answers the board's calls to `/__rb/` inside the page and adds the bar. Says whether it did. */
export function installStandalone(): boolean {
  const carried = document.getElementById('rb-standalone')?.textContent;
  if (!carried) return false;
  const round = (JSON.parse(carried) as { round: Round }).round;
  const host = createStandaloneHost(round, keepFor(round));
  const words = TEXT[round.language === 'vi' ? 'vi' : 'en'];
  const nativeFetch = window.fetch.bind(window);

  const bar = document.createElement('div');
  bar.className = 'rbsa-bar';
  bar.setAttribute('role', 'region');
  const text = document.createElement('span');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = words.download;
  bar.append(text, button);
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  document.body.append(bar);
  // The bar's height is read again whenever it changes (a phone turned sideways, the text after Submit, a font that arrives late), or the board ends behind it. living-docs-exempt — issue #20
  const fitBar = () => document.documentElement.style.setProperty('--rbsa-h', `${bar.offsetHeight || 48}px`);
  fitBar();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitBar).observe(bar);
  const say = () => void (text.textContent = host.submitted() ? words.done : words.open);
  say();

  const download = (): boolean => {
    const reply = host.reply();
    if (!reply) {
      text.textContent = words.nothing;
      return false;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`${JSON.stringify(reply, null, 2)}\n`], { type: 'application/json' }));
    link.download = `${round.id}.reply.json`;
    document.body.append(link);
    link.click();
    link.remove();
    return true;
  };
  button.addEventListener('click', download);

  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
    if (!url.startsWith('/__rb/')) return nativeFetch(input, init);
    const path = url.slice('/__rb/'.length).split('?')[0];
    if (path === 'config') return json(host.config());
    if (path === 'round') return json(host.round());
    if (path === 'probe') return json({});
    if (path !== 'answers') return json({ error: 'This copy of the board has no such call.' }, 404);
    if (init?.method !== 'POST') return json(host.answers());
    const wasSubmitted = host.submitted();
    const file = host.save(JSON.parse(String(init.body)) as SaveBody);
    say();
    // Pressing Submit is the moment the person is done: the file is offered at once (the button stays for later).
    if (!wasSubmitted && host.submitted()) download();
    return json(file);
  };
  return true;
}
