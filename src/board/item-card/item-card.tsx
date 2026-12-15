// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { type ReactNode, useState } from 'react';

import { fidelityOf } from '../../core/fidelity';
import type { Answer, Item as ItemData, Round } from '../../core/round-types';
import type { Part, TrailEntry } from '../../core/trail';
import { NONE } from '../../core/round-types';
import { useMessages } from '../i18n';

import { summaryOf } from './summary';
import { Trail } from './trail';

type Props = {
  round: Round;
  item: ItemData;
  answer: Answer | undefined;
  highlighted: boolean;
  shown: boolean;
  /** The ids of the items whose answers conflict with this one's. */
  conflictsWith: string[];
  /** After applyOps: the selectors of this item's operations that matched nothing. */
  missed: string[];
  /** After Show me: the page found no element for the target. */
  notFound: boolean;
  /** The person pressed Show me. */
  onShow: () => void;
  /** The person chose this option value (or `none`). */
  onAnswer: (value: string) => void;
  /** The person pressed the option that is already chosen: the decision is taken back. */
  onClear?: () => void;
  /** The person ticked or unticked the highlight. */
  onToggleHighlight: () => void;
  /** The person typed; `text` is the whole note. */
  onNote: (text: string) => void;
  /** The item the item rail points at (pressed, or reached with j and k): marked, so the eye finds it. */
  current?: boolean;
  /** More actions on this card (asking for a revision, ...), drawn by the unit that owns them. The card does not know what they are. */
  actions?: ReactNode;
  /** The changes of this item's answer, oldest first. */
  trail?: TrailEntry[];
  /** The parts of this item that changed since the person answered it (the round was presented again), if any. */
  changed?: Part[];
  /** The person keeps the answer given before the item changed. */
  onKeep?: () => void;
  /** What the person means by this decision (a note, a request to revise), drawn by the unit that owns it. When given it takes the place of the note box. */
  verdict?: ReactNode;
  /** The state of the decision in words, next to the question (decided, note, change requested). */
  badge?: ReactNode;
  /** The options cannot be changed (a change is requested for this item: its answer is kept, but it is not the person's decision now). */
  locked?: boolean;
  /** Folded to one line; with `onToggleFold` the card has the button that folds and opens it. */
  folded?: boolean;
  onToggleFold?: () => void;
};

const PART_WORD = { question: 'partQuestion', options: 'partOptions', diagram: 'partDiagram' } as const;

/** One item: the question, Show me with where it applies, the options (the recommended one tagged) and "no preference", the example, the notes. */
export function ItemCard({ round, item, answer, highlighted, shown, current, conflictsWith, missed, notFound, onShow, onAnswer, onClear, onToggleHighlight, onNote, actions, trail = [], changed = [], onKeep, verdict, badge, locked = false, folded = false, onToggleFold }: Props) {
  const m = useMessages();
  const name = `rb-${round.id}-${item.id}`;
  const needsNote = item.options.some((option) => option.needsNote && option.value === answer?.answer);
  const noteMissing = needsNote && !(answer?.note ?? '').trim();
  const choices = [...item.options, { value: NONE, label: round.noPreference, recommended: false }];
  const chosenOption = item.options.find((option) => option.value === answer?.answer);
  const activeDiagram = chosenOption?.diagram ?? item.diagram;
  const [expanded, setExpanded] = useState(false);
  const summary = summaryOf(item);
  const hasOwnSummary = Boolean(item.summary?.trim());
  const fold = onToggleFold ? (
    <button type='button' className='rb-fold' aria-expanded={!folded} aria-label={folded ? m.foldExpand(item.id) : m.foldCollapse(item.id)} onClick={onToggleFold}>
      {folded ? '▸' : '▾'}
    </button>
  ) : null;
  const head = (
    <div className='rb-q'>
      {fold}
      <b className='rb-id'>{item.id}</b>
      <span id={`${name}-q`}>{item.question}</span>
      {badge}
    </div>
  );
  const attrs = {
    'data-item': item.id,
    'data-locked': locked ? 'true' : undefined,
    'data-shown': shown ? 'true' : undefined,
    'data-current': current ? 'true' : undefined,
    'data-conflict': conflictsWith.length > 0 ? 'true' : undefined,
    tabIndex: -1,
    role: 'group',
    'aria-labelledby': `${name}-q`
  };
  if (folded && onToggleFold) {
    // One line: what it asks, and what is chosen (or that nothing is yet), as the answer reads in the list.
    const chosen = answer ? (answer.answer === NONE ? round.noPreference : (chosenOption?.label ?? answer.answer)) : undefined;
    return (
      <div className='rb-item' data-folded='true' {...attrs}>
        {head}
        <p className='rb-foldline' data-answered={answer ? 'true' : undefined}>
          {conflictsWith.length > 0 ? m.conflictsWith(conflictsWith.join(', ')) : chosen ? m.foldAnswered(chosen) : m.foldNotAnswered}
        </p>
      </div>
    );
  }
  return (
    <div className='rb-item' {...attrs}>
      {head}
      {summary.text ? (
        <div className='rb-sumrow'>
          <p className='rb-summary' data-clamped={summary.more && !expanded ? 'true' : undefined}>{expanded && summary.more ? item.why?.trim() : summary.text}</p>
          {summary.more ? (
            <button type='button' className='rb-more' aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? m.showLess : m.showMore}
            </button>
          ) : null}
        </div>
      ) : null}
      <details className='rb-details'>
        <summary>{m.details}</summary>
        {hasOwnSummary && item.why ? (
          <p>
            <b>{m.why}</b> {item.why}
          </p>
        ) : null}
        <p>
          <b>{m.where}</b> {item.where}
        </p>
        <p>
          <b>{m.example}</b> {item.example}
        </p>
        <p>
          <b>{m.onScreen}</b> {item.onScreen}
        </p>
      </details>
      {fidelityOf(round, item) === 'sketch' ? (
        <p className='rb-fidelity' data-fidelity='sketch'>
          {m.sketchNote}
        </p>
      ) : null}
      <div className='rb-row'>
        <button type='button' className='rb-btn' aria-pressed={shown} onClick={onShow}>
          {m.showMe}
        </button>
      </div>
      {actions}
      {changed.length > 0 && onKeep ? (
        <p className='rb-changed' role='status'>
          {m.changedSince(changed.map((part) => m[PART_WORD[part]]).join(', '))}{' '}
          <button type='button' className='rb-btn' onClick={onKeep}>
            {m.keepAnswer}
          </button>
        </p>
      ) : null}
      <Trail round={round} item={item} trail={trail} />
      {shown ? (
        <p className={notFound ? 'rb-warnline' : 'rb-muted'} role='status'>
          {notFound ? m.outlinedNothing(item.target ?? '', item.where) : m.outlined}
        </p>
      ) : null}
      {conflictsWith.length > 0 ? (
        <p className='rb-flag' role='status'>
          {m.conflictsWith(conflictsWith.join(', '))}
        </p>
      ) : null}
      <fieldset className='rb-choices' disabled={locked}>
        <legend className='rb-sr'>{m.yourAnswer(item.id)}</legend>
        {choices.map((option) => (
          <label key={option.value} className='rb-choice'>
            <input
              type='radio'
              name={name}
              value={option.value}
              checked={answer?.answer === option.value}
              onChange={() => onAnswer(option.value)}
              // A radio cannot be unchecked by the browser: pressing the chosen option again takes the decision back.
              onClick={() => (answer?.answer === option.value ? onClear?.() : undefined)}
            />
            <span>
              {option.label}
              {option.recommended ? <em className='rb-tag'>{m.recommended}</em> : null}
            </span>
          </label>
        ))}
      </fieldset>
      {missed.length > 0 ? (
        <p className='rb-warnline'>
          {m.missedAt(missed.join(', '))}
        </p>
      ) : null}

      {item.highlight ? (
        <label className='rb-choice'>
          <input type='checkbox' checked={highlighted} onChange={onToggleHighlight} />
          <span>{m.highlightWhere(item.highlight.label)}</span>
        </label>
      ) : null}
      {verdict ?? (
        <label className='rb-note'>
          <span>{needsNote ? m.noteRequired : m.noteOptional}</span>
          <textarea
            rows={2}
            value={answer?.note ?? ''}
            placeholder={m.notePlaceholder}
            aria-required={needsNote}
            aria-invalid={noteMissing}
            onChange={(event) => onNote(event.currentTarget.value)}
          />
        </label>
      )}
    </div>
  );
}
