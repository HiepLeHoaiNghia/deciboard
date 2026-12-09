// plan: projects/deciboard/plans/share-link (P4). living-docs-exempt — this repo has no docs/features; docs/sharing.md and docs/board-help.md describe the panel.
import { useMessages } from '../i18n';
import type { ShareAccess, ShareAsk, ShareExpiry, ShareList } from './share-client';

export type Expires = 'never' | 'days7' | 'submit';

export const expiryOf = (value: Expires): ShareExpiry => (value === 'days7' ? { kind: 'days', days: 7 } : value === 'submit' ? { kind: 'submit' } : { kind: 'never' });
export const valueOf = (expiry: ShareExpiry): Expires => (expiry.kind === 'days' ? 'days7' : expiry.kind);
/** The tab's own storage, or nothing when the browser refuses it (a seam for tests passes another). */
export const defaultStorage = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

type PickersProps = { access: ShareAccess; expires: Expires; onAccess: (value: ShareAccess) => void; onExpires: (value: Expires) => void; label: string };

/** The two choices of a link, a name and its select on each line: who may do what with it, and when it stops. */
export function Pickers({ access, expires, onAccess, onExpires, label }: PickersProps) {
  const m = useMessages();
  return (
    <div className='rb-share-pick'>
      <label>
        <span>{m.shareAccess}</span>
        <select aria-label={`${m.shareAccess} ${label}`} value={access} onChange={(event) => onAccess(event.currentTarget.value as ShareAccess)}>
          <option value='answer'>{m.shareAccessAnswer}</option>
          <option value='view'>{m.shareAccessView}</option>
        </select>
      </label>
      <label>
        <span>{m.shareExpires}</span>
        <select aria-label={`${m.shareExpires} ${label}`} value={expires} onChange={(event) => onExpires(event.currentTarget.value as Expires)}>
          <option value='never'>{m.shareNever}</option>
          <option value='days7'>{m.shareIn7Days}</option>
          <option value='submit'>{m.shareAfterSubmit}</option>
        </select>
      </label>
    </div>
  );
}

/** An agent asks to share the round: what it asks for, and Allow or Deny. Nothing is made until Allow. */
export function AskCard({ ask, detail, onAllow, onDeny }: { ask: ShareAsk; detail: string; onAllow: () => void; onDeny: () => void }) {
  const m = useMessages();
  return (
    <div className='rb-share-ask' role='group' aria-label={m.shareRequestTitle}>
      <b>{m.shareRequestTitle}</b>
      <p>{detail}</p>
      <div className='rb-row'>
        <button type='button' className='rb-btn rb-btn--solid' onClick={onAllow}>
          {m.shareAllow}
        </button>
        <button type='button' className='rb-btn' onClick={onDeny}>
          {m.shareDeny}
        </button>
      </div>
    </div>
  );
}

/** Why the board cannot make links, and what to do about it: the reminder a person gets when they press Share before any tunnel is set up. */
export function Why({ list }: { list: ShareList }) {
  const m = useMessages();
  if (list.code === 'two-tunnels') return <p className='rb-muted'>{m.shareTwoTunnels}</p>;
  if (list.code !== 'no-public-url') return <p className='rb-muted'>{m.shareNoStore}</p>;

  return (
    <div className='rb-share-why'>
      <p>{m.shareNeedsAddress}</p>
      {list.hint ? (
        <p>{m.shareSavedTunnel(list.hint.hostname, list.hint.port)}</p>
      ) : (
        <ul>
          <li>{m.shareTryNow}</li>
          <li>{m.shareOwnTool}</li>
          <li>{m.shareKeepAddress}</li>
        </ul>
      )}
    </div>
  );
}

/** Whether the public address opens from outside, as this board sees it: a line while it is fine, a warning with what to do when it is not. */
export function HealthNote({ health }: { health: ShareList['health'] | undefined }) {
  const m = useMessages();
  if (!health) return null;
  if (health.state === 'down') {
    return (
      <div className='rb-share-health rb-share-health-down' role='alert'>
        <b>{m.shareHealthDownTitle}</b>
        {health.reason ? <p>{m.shareHealthWhy(health.reason)}</p> : null}
        <p>{m.shareHealthAdvice}</p>
      </div>
    );
  }
  return (
    <p className='rb-muted rb-share-health' role='status'>
      {health.state === 'ok' ? m.shareHealthOk(new Date(health.checkedAt ?? 0).toLocaleTimeString()) : m.shareHealthChecking}
    </p>
  );
}
