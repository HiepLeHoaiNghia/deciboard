// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import type { ReactNode, Ref } from 'react';

import { problemsOf } from '../../core/answers';
import { progressOf } from '../../core/answers';
import type { Round } from '../../core/round-types';
import type { ReviewStore, Snapshot } from '../../core/store';
import type { Changed, TrailEntry } from '../../core/trail';

import { readyToSubmit } from '../answers-file';
import { ItemVerdict, VerdictBadge } from '../item-actions';
import { FoldBar, ItemCard } from '../item-card';
import type { Folds } from '../item-card';
import { useMessages } from '../i18n';
import { type Preset, PRESETS } from '../layout';
import type { PageReport } from '../report';
import { conflictsOf, problemLine, type Section } from '../sections';
import { Icon, ICONS } from '../shared';
import type { Requests } from '../use-feedback';
import { metaLine } from './meta-line';
import { type SubmitState, SubmitButton, UndoSend } from './submit-button';
import { tallyOf } from './verdict-state';

export type SaveStatus = { state: 'idle' | 'saving' | 'saved' | 'failed'; text: string };

type Props = {
  round: Round;
  snapshot: Snapshot;
  store: ReviewStore;
  report: PageReport;
  sections: Section[];
  openIds: string[];
  /** Pressed preset, or `null` after a drag. */
  preset: Preset | null;
  saveStatus?: SaveStatus;
  hidden: boolean;
  onPreset: (preset: Preset) => void;
  onCollapse: () => void;
  onSection: (id: string, open: boolean) => void;
  /** The scroll area of the sidebar, so the board can keep where it is scrolled. */
  scrollRef: Ref<HTMLDivElement>;
  /** The how-to line is open (shown in full) rather than folded to one line. */
  helpOpen: boolean;
  onHelp: (open: boolean) => void;
  /** The item the item rail points at; its card is marked. */
  current?: string | null;
  /** The person's requests to revise an item, and what the card needs to make one; without it the cards have no such actions. */
  requests?: Requests;
  /** Every change of an answer, and the items that changed since they were answered; each card takes its own. */
  trail?: TrailEntry[];
  changed?: Changed[];
  onKeep?: (item: string) => void;
  /** The Submit button: without it (an embedded board) there is none. `submitted` is true after the host kept the person's Submit. */
  submit?: SubmitState;
  /** Controls drawn in the progress row, after the Submit button. */
  share?: ReactNode;
  /** Which cards are folded to one line; without it the cards cannot be folded. */
  folds?: Folds;
};

const WIDTHS = [
  { preset: 'wide', label: 'presetWide' },
  { preset: 'balanced', label: 'presetBalanced' },
  { preset: 'preview', label: 'presetPreview' }
] as const;

export function Sidebar(props: Props) {
  const m = useMessages();
  const { round, snapshot, store, report, sections, openIds, preset, saveStatus, hidden } = props;
  const { answers, highlights, show } = snapshot;
  const progress = progressOf(round, answers);
  const problems = problemsOf(round, answers);
  const conflicts = conflictsOf(round, answers);
  const blocked = problemLine(problems, m);
  // The final button needs every item answered or asked to be revised, nothing in conflict and no changed item still waiting. A request to revise is a draft until it is pressed.
  const canSubmit = readyToSubmit(round, answers, { feedback: props.requests?.list, changed: props.changed });
  const tally = tallyOf(round, answers, props.requests?.list ?? []);
  // Why the final button is shut when every item shows as answered: answers kept over items that changed need a click each (`Keep my answer`); the reason is on the card, which can be far down, so it is said here too. living-docs-exempt — issue #15
  const waiting = !canSubmit && (props.changed?.length ?? 0) > 0 ? (props.changed ?? []).map((mark) => mark.item).join(', ') : null;
  const sectionOf = (id: string) => sections.find((section) => section.id === id);

  const head = (id: string) => {
    const section = sectionOf(id);
    return (
      <summary>
        <span>{section?.label}</span>
        <span className='rb-count'>{section?.count}</span>
      </summary>
    );
  };

  return (
    <aside className='rb-sidebar' aria-label={m.sidebarLabel} hidden={hidden}>
      <div className='rb-head'>
        <div className='rb-width'>
          <span className='rb-caption' id='rb-width-caption'>
            {m.width}
          </span>{' '}
          <div className='rb-seg' role='group' aria-label={m.widthGroup}>
            {WIDTHS.map(({ preset: value, label: key }) => (
              <button
                key={value}
                type='button'
                className='rb-ib'
                aria-label={m[key]}
                title={m.presetTitle(m[key], Math.round(PRESETS[value] * 100))}
                aria-pressed={preset === value}
                onClick={() => props.onPreset(value)}
              >
                <Icon path={ICONS[value]} />
              </button>
            ))}
          </div>
          {props.helpOpen ? <p className='rb-howto'>{m.dragHint}</p> : null}
        </div>
        <button
          type='button'
          className='rb-ib'
          data-focus='collapse'
          aria-label={m.collapse}
          title={m.collapseTitle}
          onClick={props.onCollapse}
        >
          <Icon path={ICONS.collapse} />
        </button>
      </div>
      <div className='rb-scroll' ref={props.scrollRef}>
        <div className='rb-intro'>
          <h1>{round.title}</h1>
          {metaLine(round.meta) ? <p className='rb-meta' title={metaLine(round.meta) ?? undefined}>{metaLine(round.meta)}</p> : null}
          <div className='rb-how' data-open={props.helpOpen ? 'true' : undefined}>
            <p>
              <b>{m.howToUse}</b> {round.how}
            </p>
            <button type='button' className='rb-btn' aria-expanded={props.helpOpen} onClick={() => props.onHelp(!props.helpOpen)}>
              {props.helpOpen ? m.hideHelp : m.showHelp}
            </button>
          </div>
          <div className='rb-progress' role='group' aria-label={m.progressLabel}>
            <b>{m.progress(progress.answered, progress.total)}</b>
            <span className='rb-meter' aria-hidden='true'>
              <i style={{ width: `${(100 * progress.answered) / progress.total}%` }} />
            </span>
            {props.submit ? (
              // The button sits in the progress row so it costs the first card no height; what it does is its tooltip, and the help line below says it in full.
              <SubmitButton submit={props.submit} changes={tally.changes} ready={canSubmit} hasRequests={Boolean(props.requests)} />
            ) : null}
            {props.share}
          </div>
          {blocked ? (
            <p className='rb-problems' role='status' aria-label={m.problemsLabel}>
              {blocked}
            </p>
          ) : null}
          {waiting ? (
            <p className='rb-problems' role='status' aria-label={m.problemsLabel} data-waiting=''>
              {m.changedWaiting(waiting)}
            </p>
          ) : null}
          {props.requests && tally.changes + tally.decided + tally.notes > 0 ? (
            <p className='rb-howto rb-vd-summary' role='status'>
              {m.submitSummary(tally.decided, tally.notes, tally.changes, tally.noReason)}
            </p>
          ) : null}
          {props.submit && (props.submit.submitted || props.submit.sent || props.helpOpen) ? (
            <p className='rb-howto rb-submit-note' role='status' data-submitted={props.submit.submitted || props.submit.sent ? 'true' : undefined}>
              {props.submit.sent ? m.sentLocked : props.submit.submitted ? (tally.changes > 0 ? m.submitSentChange : m.submitDone) : m.submitHint}
            </p>
          ) : null}
          {props.submit?.sent && props.submit.onUnsend ? <UndoSend onUnsend={props.submit.onUnsend} /> : null}
          {saveStatus && saveStatus.state !== 'idle' ? (
            <p className='rb-saved' data-state={saveStatus.state} role='status' aria-label={m.answersFileLabel}>
              {saveStatus.text}
            </p>
          ) : null}
        </div>
        {props.folds ? <FoldBar folds={props.folds} total={round.items.length} /> : null}
        {round.groups.map((group) => (
          <details
            key={group.id}
            className='rb-section'
            data-section={group.id}
            open={openIds.includes(group.id)}
            onToggle={(event) => props.onSection(group.id, event.currentTarget.open)}
          >
            {head(group.id)}
            <p className='rb-howto'>{group.how}</p>
            <div className='rb-items'>
              {round.items
                .filter((item) => item.group === group.id)
                .map((item) => (
                  <ItemCard
                    key={item.id}
                    round={round}
                    item={item}
                    answer={answers[item.id]}
                    highlighted={highlights.includes(item.id)}
                    shown={show?.id === item.id}
                    current={props.current === item.id}
                    trail={props.trail?.filter((entry) => entry.item === item.id)}
                    changed={props.changed?.find((mark) => mark.item === item.id)?.parts}
                    onKeep={props.onKeep ? () => props.onKeep?.(item.id) : undefined}
                    conflictsWith={conflicts[item.id] ?? []}
                    missed={report.ops[item.id]?.missed ?? []}
                    notFound={Boolean(item.target && report.found[item.target] === 0)}
                    onShow={() => store.show(item.id)}
                    onAnswer={(value) => store.answer(item.id, value)}
                    onClear={() => store.clearAnswer(item.id)}
                    onToggleHighlight={() => store.toggleHighlight(item.id)}
                    onNote={(text) => store.note(item.id, text)}
                    folded={props.folds?.folded(item.id)}
                    onToggleFold={props.folds ? () => props.folds?.toggle(item.id) : undefined}
                    locked={props.submit?.sent || props.requests?.list.some((entry) => entry.item === item.id)}
                    badge={
                      props.requests ? <VerdictBadge answer={answers[item.id]} feedback={props.requests.list.find((entry) => entry.item === item.id)} /> : undefined
                    }
                    verdict={
                      props.requests ? (
                        <ItemVerdict
                          round={round}
                          item={item}
                          answer={answers[item.id]}
                          feedback={props.requests.list.find((entry) => entry.item === item.id)}
                          revised={props.requests.revised.includes(item.id)}
                          paths={props.requests.paths}
                          onNote={(text) => store.note(item.id, text)}
                          onRequestRevision={(reasons, note) => props.requests?.onRequest(item.id, reasons, note)}
                          onWithdraw={() => props.requests?.onWithdraw(item.id)}
                          sent={props.submit?.sent ?? false}
                          onSend={props.submit && canSubmit ? props.submit.onSubmit : undefined}
                        />
                      ) : undefined
                    }
                  />
                ))}
            </div>
          </details>
        ))}
      </div>
    </aside>
  );
}
