import { useRef, useState } from 'react';

import type { Round } from '../../core/round-types';
import type { ReviewStore } from '../../core/store';

import { useMessages } from '../i18n';
import { FONT_NAMES, type FontSize } from '../layout';
import { loadedFrom, readText } from '../load-file';

const FONT_WORDS = { small: 'fontSmall', medium: 'fontMedium', large: 'fontLarge' } as const;

/** Three actions on the whole round, in a menu called Round that starts closed. Clearing the answers takes a second press. `explain` adds the one-line how-to. */
export function RoundActions({ round, store, explain, font, onFont }: { round: Round; store: ReviewStore; explain: boolean; font?: FontSize; onFont?: (font: FontSize) => void }) {
  const m = useMessages();
  const [sure, setSure] = useState(false);
  const [result, setResult] = useState('');
  const input = useRef<HTMLInputElement | null>(null);

  const load = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    const loaded = loadedFrom(round, await readText(file).catch(() => ''), file.name, m);
    if (loaded.ok) {
      store.reset();
      for (const item of round.items) {
        const answer = loaded.answers[item.id];
        if (answer) {
          store.answer(item.id, answer.answer);
          if (answer.note) {
            store.note(item.id, answer.note);
          }
        }
      }
    }
    setResult(loaded.message);
    if (input.current) {
      input.current.value = '';
    }
  };

  return (
    <details className='rb-actions' role='group' aria-label={m.roundActionsLabel}>
      <summary>{m.roundMenu}</summary>
      <div className='rb-row'>
        <button type='button' className='rb-btn' onClick={store.clearHighlights}>
          {m.clearHighlights}
        </button>
        <button type='button' className='rb-btn' onClick={() => input.current?.click()}>
          {m.loadAnswers}
        </button>
        <button
          type='button'
          className='rb-btn'
          onClick={() => {
            if (sure) {
              store.reset();
            }
            setSure(!sure);
          }}
          onBlur={() => setSure(false)}
        >
          {sure ? m.reallyClear : m.clearAnswers}
        </button>
        <input
          ref={input}
          type='file'
          accept='.json,application/json'
          hidden
          aria-label={m.answersFileLabel}
          onChange={(event) => void load(event.currentTarget.files?.[0])}
        />
      </div>
      {font && onFont ? (
        <div className='rb-row rb-fontsize' role='group' aria-label={m.textSize}>
          {FONT_NAMES.map((name) => (
            <button key={name} type='button' className='rb-btn' aria-pressed={font === name} onClick={() => onFont(name)}>
              {m[FONT_WORDS[name]]}
            </button>
          ))}
        </div>
      ) : null}
      {explain ? (
        <p className='rb-howto'>
          {m.roundExplain}
        </p>
      ) : null}
      {result ? (
        <p role='status' aria-label={m.loadResultLabel}>
          {result}
        </p>
      ) : null}
    </details>
  );
}
