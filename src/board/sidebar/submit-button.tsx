// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { useMessages } from '../i18n';

export type SubmitState = { submitted: boolean; sent: boolean; onSubmit: () => void; onUnsend?: () => void };

/**
 * The one button of the progress row. With change requests standing it sends them (the agent will not build); without, it confirms all.
 * Once the requests are sent it is shut, whatever else is done: nothing can be confirmed while the agent revises.
 */
export function SubmitButton({ submit, changes, ready, hasRequests }: { submit: SubmitState; changes: number; ready: boolean; hasRequests: boolean }) {
  const m = useMessages();
  const label = submit.sent ? m.submitWaiting : changes > 0 ? m.submitSend(changes) : hasRequests ? m.submitConfirm : m.submit;
  return (
    <button
      type='button'
      className={`rb-btn rb-submit-btn${changes > 0 || submit.sent ? ' rb-btn--solid' : ''}`}
      title={submit.sent ? m.sentLocked : m.submitHint}
      disabled={!ready || submit.submitted || submit.sent}
      onClick={submit.onSubmit}
    >
      {label}
    </button>
  );
}

/** After the requests were sent: takes the send back, so the requests can be changed or withdrawn (the agent may already have them). */
export function UndoSend({ onUnsend }: { onUnsend: () => void }) {
  const m = useMessages();
  return (
    <button type='button' className='rb-btn' title={m.undoSendHint} onClick={onUnsend}>
      {m.undoSend}
    </button>
  );
}
