import { basename } from 'node:path';

import type { BoardView } from './registry';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => ESCAPES[char]);

/** "3h", "12m", "40s": how long ago, in the biggest whole unit. */
export function ago(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds >= 3_600) return `${Math.floor(seconds / 3_600)}h`;
  if (seconds >= 60) return `${Math.floor(seconds / 60)}m`;
  return `${seconds}s`;
}

export const waitingOf = (views: BoardView[]): number => views.filter((view) => view.status === 'waiting').length;

const LABEL = { waiting: 'waiting', answered: 'answered', stopped: 'stopped' } as const;

function row(view: BoardView, now: number): string {
  const title = escapeHtml(view.title);
  const name = view.status === 'stopped' ? `<span class="title">${title}</span>` : `<a class="title" href="${escapeHtml(view.url)}">${title}</a>`;
  const stale = view.stale ? ' <span class="stale">stale</span>' : '';
  return (
    `<li class="board ${view.status}"><span class="status">${LABEL[view.status]}</span> ${name}` +
    ` <span class="meta">${view.answered}/${view.total} answered · started ${ago(now - view.startedAt)} ago · ${escapeHtml(view.id)}</span>${stale}</li>`
  );
}

/** The part of the page that changes: how many wait, and the boards grouped by project (waiting projects first, as the registry sorts them). */
export function renderBoards(views: BoardView[], now: number): string {
  const waiting = waitingOf(views);
  const groups = new Map<string, BoardView[]>();
  for (const view of views) groups.set(view.project, [...(groups.get(view.project) ?? []), view]);
  const sections = [...groups]
    .map(([root, boards]) => `<section><h2 title="${escapeHtml(root)}">${escapeHtml(basename(root) || root)}</h2><ul>${boards.map((view) => row(view, now)).join('')}</ul></section>`)
    .join('');
  const empty = views.length === 0 ? '<p class="empty">No boards are running.</p>' : '';
  return `<p class="count" data-waiting="${waiting}">${waiting} waiting for you</p>${empty}${sections}`;
}

const STYLE = `
:root { color-scheme: light dark; }
body { font: 15px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 52rem; padding: 0 1rem; background: Canvas; color: CanvasText; }
h1 { margin: 0 0 .25rem; font-size: 1.4rem; }
h2 { margin: 1.5rem 0 .25rem; font-size: 1rem; }
ul { list-style: none; margin: 0; padding: 0; }
.board { padding: .4rem 0; border-top: 1px solid GrayText; }
.status { display: inline-block; min-width: 5.5rem; font-weight: 600; text-transform: uppercase; font-size: .75rem; }
.board.stopped { opacity: .55; }
.board.stopped .title { text-decoration: line-through; }
.board.waiting .status { color: AccentColor; }
.meta { color: GrayText; font-size: .8rem; }
.stale { font-size: .75rem; border: 1px solid GrayText; border-radius: .25rem; padding: 0 .3rem; }
.count { font-weight: 600; }
`;

const SCRIPT = `
const app = document.getElementById('app');
const refresh = async () => {
  try {
    const reply = await fetch('/fragment', { cache: 'no-store' });
    if (!reply.ok) return;
    app.innerHTML = await reply.text();
    const waiting = app.querySelector('[data-waiting]');
    document.title = (waiting ? waiting.dataset.waiting : '0') + ' waiting \\u00b7 Deciboard';
  } catch {
    // the hub is gone: keep what is shown
  }
};
setInterval(refresh, 2000);
`;

export function renderPage(views: BoardView[], now: number): string {
  return (
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${waitingOf(views)} waiting · Deciboard</title><style>${STYLE}</style></head>` +
    `<body><h1>Deciboard</h1><div id="app">${renderBoards(views, now)}</div><script>${SCRIPT}</script></body></html>`
  );
}
