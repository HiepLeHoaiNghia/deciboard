// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import type { Round } from '../core/round-types';

import { escape } from '../host/http-util';

/** Text that cannot end its own element: `<` in JSON and `</script` in code are written so the browser reads them as text. */
const inJson = (value: unknown): string => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
const inScript = (code: string): string => code.replace(/<(\/script|!--)/gi, '<\\$1');

/** Why a round cannot travel in a file: an option that changes a page, or an outline on one, needs the page the board is beside. */
export const needsPage = (round: Round): string[] =>
  round.items.filter((item) => item.target !== undefined || item.options.some((option) => (option.ops?.length ?? 0) > 0)).map((item) => item.id);

/**
 * One HTML file that is the whole board with the round inside it: no server, no network, no account. Opened from a disk it answers the board's
 * calls inside the page (`installStandalone`), keeps the answers in the browser and offers a reply file to send back.
 */
export function standaloneHtml(round: Round, board: { js: string; css: string }): string {
  if (/<\/style/i.test(board.css)) throw new Error('The board styles contain </style: they cannot be placed inside the page.');
  return (
    `<!doctype html>\n<html lang="${escape(round.language ?? 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="referrer" content="no-referrer"><title>Review board · ${escape(round.title)}</title><style>${board.css}</style></head>` +
    `<body><div id="rb-app"></div><script id="rb-standalone" type="application/json">${inJson({ round })}</script><script type="module">${inScript(board.js)}</script></body></html>\n`
  );
}
