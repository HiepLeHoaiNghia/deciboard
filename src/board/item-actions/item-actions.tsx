// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { useState } from 'react';

import { type Feedback, REASONS } from '../../core/feedback';
import type { Answer, Item, Round } from '../../core/round-types';

import { messagesFor, useMessages } from '../i18n';

import { copyTextFor } from './copy-text';

type Verdict = 'decided' | 'note' | 'change';

type Props = {
  round: Round;
  item: Item;
  answer: Answer | undefined;
  /** The request the person already made for this item, if any. A request is a draft until the final button is pressed. */
  feedback?: Feedback;
  /** The agent presented this item again, changed. */
  revised: boolean;
  /** Where the round file and its answers file are, for the text copied for the agent. */
  paths: { round: string; answers: string };
  /** The person typed; `text` is the whole note of the answer. */
  onNote: (text: string) => void;
  /** Records the request, or changes its reasons and note. */
  onRequestRevision: (reasons: string[], note: string) => void;
  onWithdraw: () => void;
  /** Sends the requests to the agent now (the same as the button under the progress bar); absent when there is nothing to send. */
  onSend?: () => void;
  /** The requests were sent and the agent has not presented the round again: nothing on the card can be changed. */
  sent?: boolean;
  /** The clipboard (a seam for tests). */
  writeText?: (text: string) => Promise<void>;
};

const VERDICTS: { value: Verdict; label: 'verdictDecided' | 'verdictNote' | 'verdictChange' }[] = [
  { value: 'decided', label: 'verdictDecided' },
  { value: 'note', label: 'verdictNote' },
  { value: 'change', label: 'verdictChange' }
];

/**
 * What the person means by this decision, in three clear ways: it stands, it stands with a note the agent must apply, or it must be
 * revised first (with reasons, or without). A request to revise is a draft kept with the answers; the agent hears of it when the final
 * button is pressed, and builds nothing while one stands.
 */
export function ItemVerdict({ round, item, answer, feedback, revised, paths, onNote, onRequestRevision, onWithdraw, onSend, sent = false, writeText = (text) => navigator.clipboard.writeText(text) }: Props) {
  const m = useMessages();
  const [wantsNote, setWantsNote] = useState(false);
  const [said, setSaid] = useState('');
  const [byHand, setByHand] = useState<string | null>(null);
  const needsNote = item.options.some((option) => option.needsNote && option.value === answer?.answer);
  const note = answer?.note ?? '';
  const noteMissing = needsNote && !note.trim();
  const answered = answer !== undefined;
  /** `null` until something is decided: choosing an option is what makes a decision, so neither "Decided" button is lit before it. */
  const verdict: Verdict | null = feedback ? 'change' : !answered ? null : wantsNote || note.trim() || needsNote ? 'note' : 'decided';

  const choose = (next: Verdict) => {
    if (next === verdict) return;
    if (feedback) onWithdraw();
    setWantsNote(next === 'note');
    if (next === 'change') onRequestRevision([], '');
  };
  const toggleReason = (reason: string) => {
    if (!feedback) return;
    onRequestRevision(feedback.reasons.includes(reason) ? feedback.reasons.filter((entry) => entry !== reason) : [...feedback.reasons, reason], feedback.note);
  };
  const copy = async () => {
    // The prompt is for the agent: it stays in the language of the round, whatever language the person chose for the board. living-docs-exempt — docs/responsive-language.md
    const text = copyTextFor({ round, item, answer, reasons: feedback?.reasons ?? [], note: feedback?.note ?? '', paths, m: messagesFor(round.language) });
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
    <div className='rb-vd' data-verdict={verdict} data-sent={sent ? 'true' : undefined} inert={sent}>
      {revised && !feedback ? <p className='rb-ia-badge'>{m.revised}</p> : null}
      <div className='rb-vd-bar' role='group' aria-label={m.verdictLabel(item.id)}>
        {VERDICTS.map(({ value, label }) => {
          const blocked = value !== 'change' && !answered;
          return (
            <button
              key={value}
              type='button'
              className='rb-btn rb-vd-seg'
              data-verdict={value}
              aria-pressed={verdict === value}
              disabled={blocked}
              title={blocked ? m.verdictNeedsChoice : undefined}
              onClick={() => choose(value)}
            >
              {m[label]}
            </button>
          );
        })}
      </div>
      {!answered && !feedback ? <p className='rb-muted rb-vd-hint'>{m.verdictNeedsChoice}</p> : null}
      {verdict === 'note' ? (
        <label className='rb-vd-box' data-kind='note'>
          <b>{needsNote ? m.noteRequired : m.noteMustApply}</b>
          <textarea
            rows={2}
            value={note}
            placeholder={m.notePlaceholder}
            aria-required={needsNote}
            aria-invalid={noteMissing}
            onChange={(event) => onNote(event.currentTarget.value)}
          />
        </label>
      ) : null}
      {verdict === 'change' && feedback ? (
        <div className='rb-vd-box' data-kind='change'>
          <b>{m.changeBlocks}</b>
          <p className='rb-muted'>{m.lockedByChange}</p>
          <fieldset className='rb-ia-reasons'>
            <legend className='rb-sr'>{m.whyChange}</legend>
            {REASONS.map((reason) => (
              <label key={reason} className='rb-ia-chip'>
                <input type='checkbox' checked={feedback.reasons.includes(reason)} onChange={() => toggleReason(reason)} />
                <span>{m.reason(reason)}</span>
              </label>
            ))}
          </fieldset>
          <label className='rb-ia-note'>
            <span>{m.reasonOptional}</span>
            <textarea rows={2} value={feedback.note} onChange={(event) => onRequestRevision(feedback.reasons, event.currentTarget.value)} />
          </label>
          <div className='rb-row'>
            <button type='button' className='rb-btn' onClick={onWithdraw}>
              {m.withdrawChange}
            </button>
            {onSend && !sent ? (
              <button type='button' className='rb-btn rb-btn--solid' title={m.sendNowHint} onClick={onSend}>
                {m.sendNow}
              </button>
            ) : null}
            <button type='button' className='rb-btn' onClick={() => void copy()}>
              {m.copyForAgent}
            </button>
          </div>
          {said ? <p role='status'>{said}</p> : null}
          {byHand !== null ? (
            <textarea className='rb-ia-hand' readOnly aria-label={m.textForAgent} value={byHand} ref={(element) => element?.select()} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The state of one decision in words, next to its question: decided, decided with a note, or a change asked (with how many reasons). */
export function VerdictBadge({ answer, feedback }: { answer: Answer | undefined; feedback?: Feedback }) {
  const m = useMessages();
  if (feedback) {
    return (
      <span className='rb-vd-badge' data-kind={feedback.reasons.length > 0 ? 'change' : 'change-none'}>
        {feedback.reasons.length > 0 ? m.badgeChange(feedback.reasons.length) : m.badgeChangeNone}
      </span>
    );
  }
  if (!answer) return null;
  const withNote = answer.note.trim().length > 0;
  return (
    <span className='rb-vd-badge' data-kind={withNote ? 'note' : 'decided'}>
      {withNote ? m.badgeNote : m.badgeDecided}
    </span>
  );
}
