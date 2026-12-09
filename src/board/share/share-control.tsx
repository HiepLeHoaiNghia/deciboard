// plan: projects/deciboard/plans/share-link (P4). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import { useCallback, useEffect, useRef, useState } from 'react';

import { useMessages } from '../i18n';
import { Icon, ICONS } from '../shared';

import type { ShareAccess, ShareApi, ShareExpiry, ShareLink, ShareList } from './share-client';

type Props = {
  api: ShareApi;
  /** The clipboard (a seam for tests). */
  writeText?: (text: string) => Promise<void>;
  /** Where the links made in this tab are kept, so a reload does not lose them (a seam for tests). */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** How often the host is asked what changed, in ms. */
  everyMs?: number;
};

const KEPT = 'rb-share-links';
type Expires = 'never' | 'days7' | 'submit';

const expiryOf = (value: Expires): ShareExpiry => (value === 'days7' ? { kind: 'days', days: 7 } : value === 'submit' ? { kind: 'submit' } : { kind: 'never' });
const valueOf = (expiry: ShareExpiry): Expires => (expiry.kind === 'days' ? 'days7' : expiry.kind);
const defaultStorage = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/**
 * The Share button and its panel: make a link for the person who decides from outside, copy it, change who may do what with it,
 * stop it, and answer an agent that asks to share. The host keeps only a hash of each token, so a link can be shown only when it is
 * made; this tab keeps the ones it made until it is closed.
 */
export function ShareControl({ api, writeText = (text) => navigator.clipboard.writeText(text), storage = defaultStorage(), everyMs = 3000 }: Props) {
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ShareList | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(storage?.getItem(KEPT) ?? '{}') as Record<string, string>;
    } catch {
      return {};
    }
  });
  const [made, setMade] = useState<{ access: ShareAccess; expires: Expires }>({ access: 'answer', expires: 'never' });
  const [said, setSaid] = useState('');
  const [adding, setAdding] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  const remember = (id: string, url: string) =>
    setUrls((now) => {
      const next = { ...now, [id]: url };
      storage?.setItem(KEPT, JSON.stringify(next));
      return next;
    });
  const refresh = useCallback(async () => {
    try {
      setList(await api.list());
    } catch (error) {
      setSaid(m.shareFailed(error instanceof Error ? error.message : String(error)));
    }
  }, [api, m]);
  const act = async (work: () => Promise<unknown>) => {
    setSaid('');
    try {
      await work();
    } catch (error) {
      setSaid(m.shareFailed(error instanceof Error ? error.message : String(error)));
    }
    await refresh();
  };

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), everyMs);
    return () => clearInterval(timer);
  }, [refresh, everyMs]);
  const waiting = list?.requests.length ?? 0;
  useEffect(() => {
    if (waiting > 0) setOpen(true);
  }, [waiting]);

  // The panel floats over the cards under it: Esc and a press outside close it, as a menu does.
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setOpen(false);
        setAdding(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setAdding(false);
        root.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const accessText = (access: ShareAccess) => (access === 'view' ? m.shareAccessView : m.shareAccessAnswer);
  const expiresText = (expiry: ShareExpiry) => ({ never: m.shareNever, days7: m.shareIn7Days, submit: m.shareAfterSubmit })[valueOf(expiry)];
  const copy = async (url: string) => {
    try {
      await writeText(url);
      setSaid(m.shareCopied);
    } catch {
      setSaid(m.shareClipboardRefused);
    }
  };
  const pickers = (access: ShareAccess, expires: Expires, onAccess: (value: ShareAccess) => void, onExpires: (value: Expires) => void, label: string) => (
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

  /** One link: the address and its Copy first, what it allows as a line (the two choices open from it), then what happened to it and the two things to do with it. */
  const row = (link: ShareLink) => {
    const url = urls[link.id];
    return (
      <li key={link.id} className='rb-share-row'>
        {url ? (
          <div className='rb-share-url'>
            <input readOnly aria-label={m.shareLinkLabel} value={url} onFocus={(event) => event.currentTarget.select()} />
            <button type='button' className='rb-btn rb-btn--solid' onClick={() => void copy(url)}>
              {m.shareCopy}
            </button>
          </div>
        ) : (
          <p className='rb-muted'>{m.shareLinkUnknown}</p>
        )}
        <details className='rb-share-opts'>
          <summary>{m.shareRequestDetail(accessText(link.access), expiresText(link.expiry), '')}</summary>
          {pickers(link.access, valueOf(link.expiry), (access) => void act(() => api.update(link.id, { access })), (value) => void act(() => api.update(link.id, { expiry: expiryOf(value) })), link.id)}
        </details>
        <div className='rb-share-foot'>
          <span className='rb-muted'>{m.shareActivity(link.opened, link.lastOpenedAt ? new Date(link.lastOpenedAt).toLocaleString() : '')}</span>
          <span className='rb-share-acts'>
            <button
              type='button'
              className='rb-btn rb-share-act'
              onClick={() =>
                void act(async () => {
                  const next = await api.regenerate(link.id);
                  remember(next.id, next.url);
                })
              }
            >
              {m.shareRegenerate}
            </button>
            <button type='button' className='rb-btn rb-share-act rb-share-stop' onClick={() => void act(() => api.revoke(link.id))}>
              {m.shareStop}
            </button>
          </span>
        </div>
      </li>
    );
  };

  const none = list?.available && list.shares.length === 0;
  const closePanel = () => {
    setOpen(false);
    setAdding(false);
  };

  return (
    <div className='rb-share' ref={root}>
      <button type='button' className='rb-btn rb-share-btn' aria-expanded={open} aria-haspopup='dialog' onClick={() => (open ? closePanel() : setOpen(true))}>
        {m.shareButton}
        {waiting > 0 ? <span className='rb-share-count'>{m.shareWaiting(waiting)}</span> : null}
      </button>
      {open ? (
        <section className='rb-share-panel' role='dialog' aria-label={m.shareTitle}>
          <header className='rb-share-head'>
            <b>{m.shareTitle}</b>
            <button type='button' className='rb-ib' aria-label={m.shareClose} onClick={closePanel}>
              <Icon path={ICONS.close} />
            </button>
          </header>
          {said ? (
            <p className='rb-share-said' role='status'>
              {said}
            </p>
          ) : null}
          {list && !list.available ? <Why list={list} /> : null}
          {(list?.requests ?? []).map((ask) => (
            <div key={ask.id} className='rb-share-ask' role='group' aria-label={m.shareRequestTitle}>
              <b>{m.shareRequestTitle}</b>
              <p>{m.shareRequestDetail(accessText(ask.access), expiresText(ask.expiry), ask.note)}</p>
              <div className='rb-row'>
                <button
                  type='button'
                  className='rb-btn rb-btn--solid'
                  onClick={() =>
                    void act(async () => {
                      const link = await api.allow(ask.id);
                      if (link) remember(link.id, link.url);
                    })
                  }
                >
                  {m.shareAllow}
                </button>
                <button type='button' className='rb-btn' onClick={() => void act(() => api.deny(ask.id))}>
                  {m.shareDeny}
                </button>
              </div>
            </div>
          ))}
          {list?.available ? (
            <>
              {none ? <p className='rb-muted'>{m.shareNone}</p> : <ul className='rb-share-list'>{list.shares.map(row)}</ul>}
              {none || adding ? (
                <div className='rb-share-new'>
                  {pickers(made.access, made.expires, (access) => setMade({ ...made, access }), (expires) => setMade({ ...made, expires }), '')}
                  <div className='rb-row'>
                    <button
                      type='button'
                      className='rb-btn rb-btn--solid'
                      onClick={() =>
                        void act(async () => {
                          const link = await api.create({ access: made.access, expiry: expiryOf(made.expires) });
                          remember(link.id, link.url);
                          setAdding(false);
                        })
                      }
                    >
                      {m.shareCreate}
                    </button>
                    {adding ? (
                      <button type='button' className='rb-btn' onClick={() => setAdding(false)}>
                        {m.shareCancel}
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <button type='button' className='rb-btn rb-share-add' onClick={() => setAdding(true)}>
                  {m.shareCreateAnother}
                </button>
              )}
              <p className='rb-muted rb-share-note'>{m.shareOnlyWhileRunning}</p>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** Why the board cannot make links, and what to do about it: the reminder a person gets when they press Share before any tunnel is set up. */
function Why({ list }: { list: ShareList }) {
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
