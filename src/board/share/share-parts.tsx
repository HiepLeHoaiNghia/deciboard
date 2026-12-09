// plan: projects/deciboard/plans/share-link (P4). living-docs-exempt — this repo has no docs/features; docs/sharing.md and docs/board-help.md describe the panel.
import { type RefObject, useLayoutEffect, useState } from 'react';

import { useMessages } from '../i18n';
import type { ShareAccess, ShareApi, ShareAsk, ShareExpiry, ShareList } from './share-client';

export type Expires = 'never' | 'days7' | 'submit';

export const expiryOf = (value: Expires): ShareExpiry => (value === 'days7' ? { kind: 'days', days: 7 } : value === 'submit' ? { kind: 'submit' } : { kind: 'never' });
/** Whether the panel, opened from the left edge of its button, would run off the right edge of the window: then it opens from the right edge. */
export function useFlip(open: boolean, root: RefObject<HTMLElement | null>): boolean {
  const [flip, setFlip] = useState(false);
  useLayoutEffect(() => {
    if (!open) setFlip(false);
    else if (!flip && (root.current?.querySelector('.rb-share-panel')?.getBoundingClientRect().right ?? 0) > window.innerWidth - 8) setFlip(true);
  }, [open, flip, root]);
  return flip;
}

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

/** What happens once a reply is loaded: the board reads the answers again, after a moment in which the person can read that it worked. */
const readAgainSoon = (): void => void setTimeout(() => window.location.reload(), 1200);

/**
 * What to do when no link can be used (a tunnel that is refused, that stopped, or that was never wanted): download one file with the whole board in
 * it and send it by email or chat, then load the reply the other person sends back. Nothing here needs a tunnel, an account or the internet.
 */
export function FileSection({ live, api, onLoaded = readAgainSoon }: { live: string[]; api: Pick<ShareApi, 'receive'>; onLoaded?: () => void }) {
  const m = useMessages();
  const [said, setSaid] = useState('');
  const load = async (file: { text: () => Promise<string> } | undefined) => {
    if (!file) return;
    try {
      const got = await api.receive(await file.text());
      setSaid(m.shareFileLoaded(got.answered, got.total, got.status));
      onLoaded();
    } catch (error) {
      setSaid(m.shareFileLoadFailed(error instanceof Error ? error.message : String(error)));
    }
  };
  return (
    <section className='rb-share-file' aria-label={m.shareFileTitle}>
      <b>{m.shareFileTitle}</b>
      <p className='rb-muted'>{m.shareFileHow}</p>
      {live.length > 0 ? <p className='rb-muted'>{m.shareFileLive(live.join(', '))}</p> : null}
      <div className='rb-row'>
        <a className='rb-btn rb-btn--solid' href='/__rb/answerable' download>
          {m.shareFileDownload}
        </a>
        <label className='rb-btn'>
          {m.shareFileLoad}
          <input type='file' accept='.json,application/json' hidden onChange={(event) => void load(event.currentTarget.files?.[0])} />
        </label>
      </div>
      {said ? (
        <p className='rb-share-said' role='status'>
          {said}
        </p>
      ) : null}
    </section>
  );
}
