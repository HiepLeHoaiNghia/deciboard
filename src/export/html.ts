import { computeEditorialLayout } from '../render/editorial-layout';
import { parseDiagramDsl } from '../render/parser';

import { escapeHtml as e } from './escape';
import type { DecisionRecord, RecordItem } from './record';

// Colours are the system's own (light or dark as the reader's browser says); the variables are the ones the diagram's SVG names.
const STYLE = `
:root { color-scheme: light dark; --rb-bg: Canvas; --rb-surface: Canvas; --rb-surface-2: Canvas; --rb-text: CanvasText; --rb-muted: GrayText; --rb-line: GrayText; --rb-border: GrayText; --rb-accent: LinkText; --rb-ok: green; --rb-warn: darkorange; --rb-danger: crimson; }
body { margin: 0; font: 16px/1.5 system-ui, sans-serif; background: Canvas; color: CanvasText; }
main { max-width: 52rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
h1 { margin: 0 0 .5rem; } h2 { margin: 2rem 0 .5rem; border-bottom: 1px solid GrayText; } h3 { margin: 1.5rem 0 .25rem; }
dl.facts { display: flex; flex-wrap: wrap; gap: .25rem 1.5rem; margin: 0 0 1rem; } dl.facts div { display: flex; gap: .4rem; } dt { color: GrayText; } dd { margin: 0; }
.banner { padding: .5rem .75rem; border: 2px solid darkorange; border-radius: .4rem; }
ul.options { padding-left: 1.25rem; } li.chosen { font-weight: 700; } .tag { font-weight: 400; color: GrayText; }
.note { white-space: pre-wrap; margin: .25rem 0; } .meta { color: GrayText; margin: .25rem 0; }
figure.diagram { margin: .75rem 0; overflow-x: auto; } pre { overflow-x: auto; padding: .5rem; border: 1px solid GrayText; }
`;

/** The inline SVG of a diagram: the same drawing the board shows, without the namespace address (an inline SVG does not need it, and the file names no address at all). */
function diagram(record: DecisionRecord, source: string): string {
  const parsed = parseDiagramDsl(source);
  if (!parsed.ok) {
    return `<p class="meta">${e(record.labels.diagramFailed)}</p><pre>${e(source)}</pre>`;
  }
  const svg = computeEditorialLayout(parsed.ast).svg.replace(/\sxmlns="[^"]*"/, '');
  return `<figure class="diagram" aria-label="${e(record.labels.diagram)}">${svg}</figure>`;
}

function item(record: DecisionRecord, entry: RecordItem): string {
  const { labels } = record;
  const tag = (word: string) => ` <span class="tag">(${e(word)})</span>`;
  const options = entry.options
    .map((option) => `<li${option.chosen ? ' class="chosen"' : ''}>${e(option.label)}${option.recommended ? tag(labels.recommended) : ''}${option.chosen ? tag(labels.chosen) : ''}</li>`)
    .join('');
  const none = entry.noPreference === undefined ? '' : `<li class="chosen">${e(entry.noPreference)}${tag(labels.chosen)}</li>`;
  return [
    `<article id="${e(entry.id)}">`,
    `<h3>${e(entry.id)} · ${e(entry.question)}</h3>`,
    entry.why ? `<p><strong>${e(labels.why)}:</strong> ${e(entry.why)}</p>` : '',
    `<ul class="options" aria-label="${e(labels.options)}">${options}${none}</ul>`,
    entry.answered ? '' : `<p class="meta">${e(labels.notAnswered)}.</p>`,
    entry.answeredAt ? `<p class="meta">${e(labels.answered)}: ${e(entry.answeredAt)}</p>` : '',
    entry.note.trim() !== '' ? `<p class="note"><strong>${e(labels.note)}:</strong> ${e(entry.note)}</p>` : '',
    entry.diagram ? diagram(record, entry.diagram) : '',
    '</article>'
  ]
    .filter(Boolean)
    .join('\n');
}

/** The record as one HTML document with its style inside. Nothing in it runs or loads. */
export function renderHtml(record: DecisionRecord): string {
  const { labels, header } = record;
  const facts: [string, string | undefined][] = [
    [labels.project, header.project],
    [labels.branch, header.branch],
    [labels.agent, header.agent],
    [labels.ticket, header.ticket],
    [labels.created, header.createdAt],
    [labels.section, record.section?.label],
    [labels.status, `${record.status} (${labels.progress(record.answered, record.total)})`]
  ];
  const body: string[] = [`<h1>${e(record.title)}</h1>`];
  body.push(`<dl class="facts">${facts.filter(([, value]) => value).map(([label, value]) => `<div><dt>${e(label)}</dt><dd>${e(value ?? '')}</dd></div>`).join('')}</dl>`);
  if (record.incomplete) {
    body.push(`<p class="banner" role="status"><strong>${e(labels.incomplete)}</strong> — ${e(record.unanswered.length > 0 ? labels.missing(record.answered, record.total, record.unanswered.join(', ')) : labels.issues)}</p>`);
  }
  let group: string | undefined;
  for (const entry of record.items) {
    if (!record.section && entry.group.id !== group) {
      group = entry.group.id;
      body.push(`<h2>${e(entry.group.label)}</h2>`);
    }
    body.push(item(record, entry));
  }
  const head = `<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="deciboard-snapshot" content="read-only">`;
  return `<!doctype html>\n<html lang="${record.language}">\n<head>\n${head}\n<title>${e(record.title)}</title>\n<style>${STYLE}</style>\n</head>\n<body>\n<main>\n${body.join('\n')}\n</main>\n<footer class="meta">${e(labels.readOnly)}</footer>\n</body>\n</html>\n`;
}
