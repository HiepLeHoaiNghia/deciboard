import { useEffect, useState } from 'react';

import { useMessages } from '../i18n';
import type { RailItem, RailStatus } from './rail-items';

const MARK: Record<RailStatus, string> = { unanswered: '○', answered: '✓', conflict: '!', revision: '✎', changed: '≠' };
const WORD = { unanswered: 'statusUnanswered', answered: 'statusAnswered', conflict: 'statusConflict', revision: 'statusRevision', changed: 'statusChanged' } as const;

type Props = {
  items: RailItem[];
  /** The item last pressed or reached by key, or `null`. */
  current: string | null;
  onSelect: (id: string) => void;
};

/** A key press that belongs to a text field is never navigation: the person is typing. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  return target.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes((target as HTMLInputElement).type);
}

/**
 * Every item of the round in a column that is always in view: its id, a status that is a mark and a word (never only a colour), a count
 * of what is left, a filter for what is not answered yet, and `j` / `k` to step to the next or the previous item shown.
 */
export function ItemRail({ items, current, onSelect }: Props) {
  const m = useMessages();
  const [unansweredOnly, setUnansweredOnly] = useState(false);
  const shown = unansweredOnly ? items.filter((item) => item.status !== 'answered') : items;
  const left = items.filter((item) => item.status !== 'answered').length;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.key !== 'j' && event.key !== 'k') || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      const at = shown.findIndex((item) => item.id === current);
      const next = event.key === 'j' ? (at === -1 ? 0 : at + 1) : at === -1 ? -1 : at - 1;
      if (next >= 0 && next < shown.length) onSelect(shown[next].id);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown, current, onSelect]);

  return (
    <nav className='rb-irail' aria-label={m.itemsOfRound}>
      <div className='rb-irail-head'>
        <b>{left === 0 ? m.allAnswered : m.nLeft(left)}</b>
        <label>
          <input type='checkbox' checked={unansweredOnly} onChange={(event) => setUnansweredOnly(event.currentTarget.checked)} />
          <span>{m.unansweredOnly}</span>
        </label>
      </div>
      <ol>
        {shown.map((item) => (
          <li key={item.id}>
            <button
              type='button'
              className='rb-ri'
              data-id={item.id}
              data-status={item.status}
              aria-current={item.id === current ? 'true' : undefined}
              title={`${item.id} · ${item.title}`}
              onClick={() => onSelect(item.id)}
            >
              <span>{item.id}</span>
              <i aria-hidden='true'>{MARK[item.status]}</i>
              <span className='rb-sr'>{m[WORD[item.status]]}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
