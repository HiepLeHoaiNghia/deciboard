import { useState } from 'react';

import { type Feedback, REASONS } from '../../core/feedback';
import type { Answer, Item, Round } from '../../core/round-types';

import { useMessages } from '../i18n';

import { copyTextFor } from './copy-text';

type Props = {
  round: Round;
  item: Item;
  answer: Answer | undefined;
  /** The request the person already made for this item, if any. */
  feedback?: Feedback;
  /** The agent presented this item again, changed. */
  revised: boolean;
  /** Where the round file and its answers file are, for the text copied for the agent. */
  paths: { round: string; answers: string };
  onRequestRevision: (reasons: string[], note: string) => void;
  onWithdraw?: () => void;
  /** The clipboard (a seam for tests). */
  writeText?: (text: string) => Promise<void>;
};

/**
 * Two ways to tell an agent that this decision is unclear: copy a ready prompt for any agent, or record a request that releases an
 * agent that is waiting. The reasons are chips; the answer already given is kept either way.
 */
export function ItemActions({ round, item, answer, feedback, revised, paths, onRequestRevision, onWithdraw, writeText = (text) => navigator.clipboard.writeText(text) }: Props) {
  const m = useMessages();
  const [reasons, setReasons] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [said, setSaid] = useState('');
  const [byHand, setByHand] = useState<string | null>(null);

  const copy = async () => {
    const text = copyTextFor({ round, item, answer, reasons, note, paths, m });
    try {
      await writeText(text);
      setByHand(null);
      setSaid(m.copiedForAgent);
    } catch {
      setByHand(text);
      setSaid(m.clipboardRefused);
    }
  };

  return (
    <div className='rb-ia'>
      {feedback ? (
        <p className='rb-ia-flag' role='status'>
          {m.needsRevision(feedback.reasons.length > 0 ? feedback.reasons.map(m.reason).join(', ') : m.noReason, feedback.note ?? '')}
          {onWithdraw ? (
            <>
              {' '}
              <button type='button' className='rb-btn' onClick={onWithdraw}>
                {m.withdraw}
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {revised && !feedback ? <p className='rb-ia-badge'>{m.revised}</p> : null}
      <details className='rb-ia-menu'>
        <summary>{m.askForChange}</summary>
        <fieldset className='rb-ia-reasons'>
          <legend className='rb-sr'>{m.whyChange}</legend>
          {REASONS.map((reason) => (
            <label key={reason} className='rb-ia-chip'>
              <input
                type='checkbox'
                checked={reasons.includes(reason)}
                onChange={() => setReasons((now) => (now.includes(reason) ? now.filter((entry) => entry !== reason) : [...now, reason]))}
              />
              <span>{m.reason(reason)}</span>
            </label>
          ))}
        </fieldset>
        <label className='rb-ia-note'>
          <span>{m.noteForAgent}</span>
          <textarea rows={2} value={note} onChange={(event) => setNote(event.currentTarget.value)} />
        </label>
        <div className='rb-row'>
          <button type='button' className='rb-btn' onClick={() => void copy()}>
            {m.copyForAgent}
          </button>
          <button type='button' className='rb-btn rb-btn--solid' onClick={() => onRequestRevision(reasons, note)}>
            {m.requestRevision}
          </button>
        </div>
        {said ? <p role='status'>{said}</p> : null}
        {byHand !== null ? (
          <textarea className='rb-ia-hand' readOnly aria-label={m.textForAgent} value={byHand} ref={(element) => element?.select()} />
        ) : null}
      </details>
    </div>
  );
}
