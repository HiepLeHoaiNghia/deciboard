import { splitFlag } from './arg-util';

export type ExportParsed =
  | { kind: 'export'; source: string; format: 'md' | 'html'; section: string | undefined; output: string | undefined; revision: number | undefined }
  | { kind: 'error'; message: string };

const USAGE = 'Usage: deciboard export <round.json | history id> --format md|html [--section ID] [-o FILE] [--revision N]';
const fail = (message: string): ExportParsed => ({ kind: 'error', message: `${message}\n${USAGE}` });

export function parseExport(args: string[]): ExportParsed {
  const sources: string[] = [];
  let format: string | undefined;
  let section: string | undefined;
  let output: string | undefined;
  let revision: number | undefined;
  for (let at = 0; at < args.length; at += 1) {
    const [flag, inline] = splitFlag(args[at]);
    if (['--format', '--section', '-o', '--output', '--revision'].includes(flag)) {
      const value = inline ?? args[++at];
      if (value === undefined || value.startsWith('-')) return fail(`${flag} needs a value.`);
      if (flag === '--format') format = value;
      else if (flag === '--section') section = value;
      else if (flag === '--revision') {
        if (!/^[1-9]\d*$/.test(value)) return fail(`--revision needs a whole number from 1, not "${value}".`);
        revision = Number(value);
      } else output = value;
    } else if (flag.startsWith('-')) {
      return fail(`Unknown option ${flag}.`);
    } else {
      sources.push(flag);
    }
  }
  if (sources.length === 0) return fail('Name the round file or the history id to export.');
  if (sources.length > 1) return fail(`Unexpected extra argument "${sources[1]}": one source only.`);
  if (format !== 'md' && format !== 'html') return fail(`--format needs md or html, not "${format ?? ''}".`);
  return { kind: 'export', source: sources[0], format, section, output, revision };
}
