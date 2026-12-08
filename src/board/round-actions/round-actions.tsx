// living-docs-exempt — this repo has no docs/features; the README and docs/revision-requests.md describe the board.
import { useEffect, useRef, useState } from 'react';

import type { Round } from '../../core/round-types';
import type { ReviewStore } from '../../core/store';

import { useMessages } from '../i18n';
import { FONT_NAMES, type FontSize } from '../layout';
import { loadedFrom, readText } from '../load-file';
import { Icon, ICONS } from '../shared';

const FONT_WORDS = { small: 'fontSmall', medium: 'fontMedium', large: 'fontLarge' } as const;

type Props = {
  round: Round;
  store: ReviewStore;
  font?: FontSize;
  onFont?: (font: FontSize) => void;
  /** There is an answer to take back; without one "Clear answers" is off. */
  hasAnswers?: boolean;
  /** There is an outline on the page; without one "Clear highlights" is off. */
  hasHighlights?: boolean;
};

/**
 * The actions on the whole round, in a small menu that floats at the edge of the page, beside the sidebar, where they are in sight and one
 * press away: clear the outlines, load answers, clear the answers (the second press confirms), the text size. Each is an icon with a
 * name that shows when the pointer or the keyboard is on it.
 */
export function RoundActions({ round, store, font, onFont, hasAnswers = true, hasHighlights = true }: Props) {
  const m = useMessages();
  const [sure, setSure] = useState(false);
  const [result, setResult] = useState('');
  const [sizes, setSizes] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  // What was said about a file is read once, then it goes.
  useEffect(() => {
    if (!result) return undefined;
    const timer = window.setTimeout(() => setResult(''), 8000);
    return () => window.clearTimeout(timer);
  }, [result]);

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

  const clearName = sure ? m.reallyClear : m.clearAnswers;

  return (
    <div className='rb-fab-anchor'>
      <div className='rb-fab' role='toolbar' aria-orientation='vertical' aria-label={m.roundActionsLabel}>
        <button type='button' className='rb-ib' data-label={m.clearHighlights} aria-label={m.clearHighlights} disabled={!hasHighlights} onClick={store.clearHighlights}>
          <Icon path={ICONS.outlineOff} />
        </button>
        <button type='button' className='rb-ib' data-label={m.loadAnswers} aria-label={m.loadAnswers} onClick={() => input.current?.click()}>
          <Icon path={ICONS.upload} />
        </button>
        <button
          type='button'
          className='rb-ib'
          data-label={clearName}
          data-armed={sure ? '' : undefined}
          aria-label={clearName}
          disabled={!hasAnswers && !sure}
          onClick={() => {
            if (sure) {
              store.reset();
            }
            setSure(!sure);
          }}
          onBlur={() => setSure(false)}
        >
          <Icon path={ICONS.trash} />
        </button>
        {font && onFont ? (
          <div className='rb-fab-size'>
            <button type='button' className='rb-ib' data-label={sizes ? undefined : m.textSize} aria-label={m.textSize} aria-expanded={sizes} onClick={() => setSizes(!sizes)}>
              <Icon path={ICONS.textSize} />
            </button>
            {sizes ? (
              <div className='rb-fontsize' role='group' aria-label={m.textSize}>
                {FONT_NAMES.map((name) => (
                  <button key={name} type='button' className='rb-btn' aria-pressed={font === name} onClick={() => onFont(name)}>
                    {m[FONT_WORDS[name]]}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <input ref={input} type='file' accept='.json,application/json' hidden aria-label={m.answersFileLabel} onChange={(event) => void load(event.currentTarget.files?.[0])} />
        {result ? (
          <p className='rb-fab-result' role='status' aria-label={m.loadResultLabel}>
            {result}
          </p>
        ) : null}
      </div>
    </div>
  );
}
