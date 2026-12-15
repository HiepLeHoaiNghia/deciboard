// living-docs-exempt — this repo has no docs/features; the README and docs/revision-requests.md describe the board.
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import type { Round } from '../../core/round-types';
import type { ReviewStore } from '../../core/store';

import { type Language, LANGUAGE_NAMES, LANGUAGES, useMessages } from '../i18n'; // living-docs-exempt — docs/responsive-language.md
import { FONT_NAMES, type FontSize } from '../layout';
import { loadedFrom, readText } from '../load-file';
import { Icon, ICONS } from '../shared';

import { ExportDialog } from './export-dialog';
import { useMenuPlace } from './use-menu-place';

const FONT_WORDS = { small: 'fontSmall', medium: 'fontMedium', large: 'fontLarge' } as const;

type Props = {
  round: Round;
  store: ReviewStore;
  /** What the Export button opens (the export of the answers); without it the menu has no Export button. Given by the board, so the menu knows nothing of the export. */
  exportView?: ReactNode;
  font?: FontSize;
  onFont?: (font: FontSize) => void;
  /** The language the words of the board are in, and the way to change it; without `onLanguage` the menu has no Language entry. */
  language?: Language;
  onLanguage?: (language: Language) => void;
  /** There is an answer to take back; without one "Clear answers" is off. */
  hasAnswers?: boolean;
  /** There is an outline on the page; without one "Clear highlights" is off. */
  hasHighlights?: boolean;
  /** Where the place of the menu is remembered (the browser's, as the text size is); without it the place is kept for this visit only. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
};

/**
 * The actions on the whole round, in a small menu that floats at the edge of the page, beside the sidebar, where they are in sight and one
 * press away: clear the outlines, load answers, clear the answers (the second press confirms), the text size. Each is an icon with a
 * name that shows when the pointer or the keyboard is on it.
 */
export function RoundActions({ round, store, exportView, font, onFont, language, onLanguage, hasAnswers = true, hasHighlights = true, storage = null }: Props) {
  const m = useMessages();
  const [sure, setSure] = useState(false);
  const [result, setResult] = useState('');
  const [sizes, setSizes] = useState(false);
  const [languages, setLanguages] = useState(false);
  const [exporting, setExporting] = useState(false);
  const closeExport = useCallback(() => setExporting(false), []);
  const input = useRef<HTMLInputElement | null>(null);
  const anchor = useRef<HTMLDivElement | null>(null);
  const bar = useRef<HTMLDivElement | null>(null);
  const { place, dragging, grip, fold } = useMenuPlace(storage, anchor, bar);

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
    <div className='rb-fab-anchor' ref={anchor}>
      <div
        className='rb-fab'
        ref={bar}
        role='toolbar'
        aria-orientation='vertical'
        aria-label={m.roundActionsLabel}
        data-dragging={dragging ? '' : undefined}
        data-folded={place.folded ? '' : undefined}
        style={{ transform: `translate(${place.x}px, ${place.y}px)` }}
      >
        <button type='button' className='rb-fab-grip' aria-label={m.menuMove} title={m.menuMoveHint} {...grip}>
          <Icon path={ICONS.grip} />
        </button>
        <button type='button' className='rb-ib' data-label={place.folded ? m.menuUnfold : m.menuFold} aria-label={place.folded ? m.menuUnfold : m.menuFold} aria-expanded={!place.folded} onClick={fold}>
          <Icon path={place.folded ? ICONS.chevronDown : ICONS.chevronUp} />
        </button>
        {place.folded ? null : (
          <>
            <button type='button' className='rb-ib' data-label={m.clearHighlights} aria-label={m.clearHighlights} disabled={!hasHighlights} onClick={store.clearHighlights}>
              <Icon path={ICONS.outlineOff} />
            </button>
            <button type='button' className='rb-ib' data-label={m.loadAnswers} aria-label={m.loadAnswers} onClick={() => input.current?.click()}>
              <Icon path={ICONS.upload} />
            </button>
            {exportView ? (
              <button type='button' className='rb-ib' data-label={m.exportLabel} aria-label={m.exportLabel} aria-expanded={exporting} aria-haspopup='dialog' onClick={() => setExporting(!exporting)}>
                <Icon path={ICONS.download} />
              </button>
            ) : null}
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
            {language && onLanguage ? (
              <div className='rb-fab-size'>
                <button type='button' className='rb-ib' data-label={languages ? undefined : m.languageLabel} aria-label={m.languageLabel} aria-expanded={languages} onClick={() => setLanguages(!languages)}>
                  <Icon path={ICONS.language} />
                </button>
                {languages ? (
                  <div className='rb-fontsize' role='group' aria-label={m.languageLabel}>
                    {LANGUAGES.map((name) => (
                      <button key={name} type='button' className='rb-btn' lang={name} aria-pressed={language === name} onClick={() => onLanguage(name)}>
                        {LANGUAGE_NAMES[name]}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        <input ref={input} type='file' accept='.json,application/json' hidden aria-label={m.answersFileLabel} onChange={(event) => void load(event.currentTarget.files?.[0])} />
        {result ? (
          <p className='rb-fab-result' role='status' aria-label={m.loadResultLabel}>
            {result}
          </p>
        ) : null}
      </div>
      {exporting && exportView ? <ExportDialog onClose={closeExport}>{exportView}</ExportDialog> : null}
    </div>
  );
}
