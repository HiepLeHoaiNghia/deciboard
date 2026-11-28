const HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Text for an HTML body or an attribute: the five characters that can open a tag, close a quote or start an entity. */
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => HTML[char]);

/** Text for one line of Markdown: no HTML can start (`&`, `<`, `>` become entities) and nothing makes emphasis, a link, a code span or a table cell. */
export const escapeMarkdown = (text: string): string =>
  text
    .replace(/\s*\n\s*/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_[\]|]/g, (char) => `\\${char}`)
    .trim();
