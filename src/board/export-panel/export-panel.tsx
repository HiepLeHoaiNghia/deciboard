import { useState } from 'react';

import { exportOf } from '../../core/answers';
import type { Answers, Round } from '../../core/round-types';
import { renderHtml } from '../../export/html';
import { renderMarkdown } from '../../export/markdown';
import { buildRecord } from '../../export/record';

import { type Messages, useMessages } from '../i18n';
import { Icon, ICONS } from '../shared';

const FILE = 'review.json';

/** Copies text; where the clipboard is refused, selects the text so the person can copy it by hand. */
async function copy(text: string, field: HTMLTextAreaElement | null, m: Messages, said: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(text);
    return said;
  } catch {
    field?.select();
    return m.copyFailed;
  }
}

function download(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * `review.json`: the answers in the order of the round and the unanswered ids. While two answers conflict, or a change request has no
 * note, there is no JSON: the box says which, naming the pair or the item, and Copy and Download are off.
 */
export function ExportPanel({ round, answers }: { round: Round; answers: Answers }) {
  const m = useMessages();
  const [said, setSaid] = useState('');
  const [field, setField] = useState<HTMLTextAreaElement | null>(null);
  const result = exportOf(round, answers);
  // `in` narrows the union in strict and non-strict builds alike (packages/web compiles this file without strictNullChecks).
  const problems = 'problems' in result ? result.problems : null;
  const json = 'json' in result ? result.json : '';
  const everyoneAnswered = round.items.every((entry) => answers[entry.id]);
  const record = () => buildRecord({ round, answers, status: problems === null && everyoneAnswered ? 'answered' : 'in-progress' });
  return (
    <>
      <p className='rb-howto'>
        {m.exportIntro}
      </p>
      {problems === null ? (
        <textarea
          ref={setField}
          className='rb-field'
          readOnly
          aria-label={FILE}
          value={json}
          onFocus={(event) => event.currentTarget.select()}
        />
      ) : (
        <div className='rb-alert' role='alert'>
          <b>
            {problems?.some((problem) => problem.kind === 'conflict')
              ? m.notExportedConflict
              : m.notExportedNote}
          </b>
          <ul>
            {problems?.map((problem) => (
              <li key={problem.message}>{problem.message}</li>
            ))}
          </ul>
          <p>{m.noFileUntilFixed(FILE)}</p>
        </div>
      )}
      <div className='rb-row'>
        <button
          type='button'
          className='rb-btn rb-btn--solid'
          disabled={problems !== null}
          onClick={async () => setSaid(await copy(json, field, m, m.copiedFile(FILE)))}
        >
          {m.copyFile(FILE)}
        </button>
        <button type='button' className='rb-btn' disabled={problems !== null} onClick={() => download(json, FILE, 'application/json')}>
          <Icon path={ICONS.download} /> {m.downloadFile(FILE)}
        </button>
        <button type='button' className='rb-btn' onClick={async () => setSaid(await copy(renderMarkdown(record()), null, m, m.copiedMarkdown))}>
          {m.copyMarkdown}
        </button>
        <button type='button' className='rb-btn' onClick={() => download(renderHtml(record()), 'decision-record.html', 'text/html')}>
          <Icon path={ICONS.download} /> {m.downloadHtml}
        </button>
        <span role='status'>{said}</span>
      </div>
    </>
  );
}
