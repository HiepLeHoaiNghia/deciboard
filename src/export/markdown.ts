import { escapeMarkdown } from './escape';
import type { DecisionRecord, RecordItem } from './record';

/** `Label: text` for one line; a text of several lines is a quotation under the label, so it stays one block. */
function field(label: string, text: string): string[] {
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line !== '');
  if (lines.length <= 1) return [`${label}: ${escapeMarkdown(lines[0] ?? '')}`];
  return [`${label}:`, ...lines.map((line) => `> ${escapeMarkdown(line)}`)];
}

/** A fence longer than any run of backticks inside, so the diagram cannot end it early. */
function fenced(source: string): string[] {
  const longest = Math.max(0, ...[...source.matchAll(/`+/g)].map((run) => run[0].length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return [`${fence}deciboard-diagram`, source, fence];
}

function itemLines(record: DecisionRecord, item: RecordItem): string[] {
  const { labels } = record;
  const lines = ['', `### ${escapeMarkdown(item.id)} · ${escapeMarkdown(item.question)}`, ''];
  if (item.why) lines.push(...field(labels.why, item.why), '');
  for (const option of item.options) {
    const marks = [option.recommended ? `(${labels.recommended})` : '', option.chosen ? `(${labels.chosen})` : ''].filter(Boolean).join(' ');
    const label = escapeMarkdown(option.label);
    lines.push(`- ${option.chosen ? `**${label}**` : label}${marks ? ` ${marks}` : ''}`);
  }
  if (item.noPreference !== undefined) lines.push(`- **${escapeMarkdown(item.noPreference)}** (${labels.chosen})`);
  lines.push('');
  if (!item.answered) lines.push(`${labels.notAnswered}.`);
  if (item.answeredAt) lines.push(`${labels.answered}: ${escapeMarkdown(item.answeredAt)}`, '');
  if (item.note.trim() !== '') lines.push(...field(labels.note, item.note), '');
  if (item.diagram) lines.push(`${labels.diagram}:`, '', ...fenced(item.diagram), '');
  return lines;
}

/** The record as one Markdown document: header, a banner when it is not finished, then every item with all its options. */
export function renderMarkdown(record: DecisionRecord): string {
  const { labels, header } = record;
  const lines = [`# ${escapeMarkdown(record.title)}`, ''];
  const facts: [string, string | undefined][] = [
    [labels.project, header.project],
    [labels.branch, header.branch],
    [labels.agent, header.agent],
    [labels.ticket, header.ticket],
    [labels.created, header.createdAt],
    [labels.section, record.section?.label],
    [labels.status, `${record.status} (${labels.progress(record.answered, record.total)})`]
  ];
  for (const [label, value] of facts) if (value) lines.push(`- ${label}: ${escapeMarkdown(value)}`);
  if (record.incomplete) {
    lines.push('', `> **${labels.incomplete}** — ${record.unanswered.length > 0 ? labels.missing(record.answered, record.total, record.unanswered.join(', ')) : labels.issues}`);
  }
  let group: string | undefined;
  for (const item of record.items) {
    if (!record.section && item.group.id !== group) {
      group = item.group.id;
      lines.push('', `## ${escapeMarkdown(item.group.label)}`);
    }
    lines.push(...itemLines(record, item));
  }
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}
