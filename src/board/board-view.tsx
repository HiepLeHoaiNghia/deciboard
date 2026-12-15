// living-docs-exempt — this repo has no docs/features; docs/sharing.md and docs/export.md describe the board's menu and Share panel.
import { type CSSProperties, useMemo, useState } from 'react';

import { problemsOf, progressOf } from '../core/answers';
import { accentOf } from '../core/highlight-color';
import type { ReviewStore } from '../core/store';

import type { ReviewBoardProps } from './board-props';
import { useFrameReload } from './frame-reload';
import { ExportPanel } from './export-panel';
import { useMessages } from './i18n';
import { defaultStorage, moveWidth, PageToggle, Splitter, useBoardLayout, useStageToggle } from './layout';
import { useFolds } from './item-card';
import { ItemRail, OverviewRail, useItemRail } from './overview-rail';
import { RoundActions } from './round-actions';
import { sectionsOf } from './sections';
import { Sidebar } from './sidebar';
import { Stage, stageModelOf } from './stage';
import { CompareWideContext } from './stage/compare-wide';
import { useBoard } from './use-board';
import { useFeedback } from './use-feedback';
import { useProber } from './use-prober';

/** The board with everything it is made of; `ReviewBoard` draws it inside the table of words of the round. */
function BoardBody(props: ReviewBoardProps & { compareWide: boolean }) {
  const { compareWide } = props;
  const { round, target, initialAnswers, onAnswers, saveStatus, theme, layoutStorage, changes } = props;
  const board = useBoard({ round, target: target ?? '', initialAnswers, onAnswers });
  useFrameReload(board.frameRef, changes);
  useProber({ round, target, frameRef: board.frameRef, onProbe: props.onProbe });
  // The stage follows the item the person is working on: the last one they chose an option of, pressed Show me on or stepped to (#52). Show me alone used to be the only thing that moved it.
  const [focus, setFocus] = useState<string | null>(null);
  const store = useMemo<ReviewStore>(
    () => ({
      ...board.store,
      show: (id) => {
        setFocus(id);
        return board.store.show(id);
      },
      answer: (id, value) => {
        setFocus(id);
        board.store.answer(id, value);
      }
    }),
    [board.store]
  );
  const { snapshot } = board;
  const m = useMessages();
  const sections = sectionsOf(round, snapshot.answers, m);
  const storage = layoutStorage === undefined ? defaultStorage() : layoutStorage;
  const ui = useBoardLayout(round.id, sections.map((section) => section.id), storage, compareWide);
  const progress = progressOf(round, snapshot.answers);
  const requests = useFeedback(
    snapshot.answers,
    { feedback: props.initialFeedback, revised: props.initialRevised, paths: props.paths },
    props.onFeedback
  );
  const rail = useItemRail(round, snapshot.answers, (groupId) => ui.setSection(groupId, true), requests.list, props.changed); // living-docs-exempt — docs/item-rail.md
  // A card that asks to be looked at is not folded: a request to revise, or an item that changed since it was answered.
  const folds = useFolds(round, snapshot.answers, [...requests.list.map((entry) => entry.item), ...(props.changed ?? []).map((mark) => mark.item)]);
  const stage = stageModelOf({
    round,
    answers: snapshot.answers,
    show: snapshot.show,
    focus,
    target,
    picture: board.picture,
    frame: {
      ref: board.frameRef,
      src: board.frameSrc,
      onLoad: board.onFrameLoad,
      connection: board.connection,
      notice: board.notice,
      address: board.address
    },
    onChoose: (itemId, value) => {
      board.store.show(itemId);
      board.store.answer(itemId, value);
    }
  });
  const style = { ...ui.vars, '--rb-show': accentOf(round) } as CSSProperties;
  const page = useStageToggle(snapshot.show);
  // On a narrow window the sidebar is the whole board, so a collapsed state (saved from a wide window, or tapped by mistake) is ignored: it would leave only the rail.
  // living-docs-exempt — small layout fix for issue #20; plan-exempt — same.
  const collapsed = !ui.layout.open && !page.narrow;

  return (
    <div
      ref={ui.rootRef}
      className='rb-root'
      data-theme={theme}
      data-dragging={ui.dragging ? '' : undefined}
      data-narrow={page.narrow ? '' : undefined}
      data-stage-open={page.open ? '' : undefined}
      style={style}
    >
      {page.narrow ? <PageToggle open={page.open} onToggle={page.toggle} /> : null}
      <Stage model={stage} />
      <RoundActions
        round={round}
        store={store}
        exportView={<ExportPanel round={round} answers={snapshot.answers} />}
        font={ui.font}
        onFont={ui.setFont}
        language={props.language ?? round.language ?? 'en'}
        onLanguage={props.onLanguage}
        hasAnswers={progress.answered > 0}
        hasHighlights={snapshot.highlights.length > 0 || snapshot.show !== null}
        storage={storage}
      />
      {ui.layout.open ? (
        <ItemRail
          items={rail.items}
          current={rail.current}
          onSelect={(id) => {
            setFocus(id);
            folds.unfold(id);
            rail.select(id);
          }}
        />
      ) : null}
      {ui.layout.open ? (
        <Splitter
          width={ui.width}
          max={moveWidth(ui.width, 'End', ui.total) ?? ui.width}
          onKey={ui.key}
          onDrag={ui.drag}
          onDragging={ui.setDragging}
        />
      ) : null}
      <Sidebar
        current={rail.current}
        folds={folds}
        requests={requests}
        trail={props.history}
        changed={props.changed}
        onKeep={props.onKeep}
        submit={props.onSubmit ? { submitted: props.submitted ?? false, sent: props.revisionSent ?? false, onSubmit: props.onSubmit, onUnsend: props.onUnsend } : undefined}
        share={props.share}
        round={round}
        snapshot={snapshot}
        store={store}
        report={board.report}
        sections={sections}
        openIds={ui.layout.sections}
        preset={ui.layout.px === null ? ui.layout.preset : null}
        saveStatus={saveStatus}
        hidden={collapsed}
        onPreset={ui.setPreset}
        onCollapse={() => ui.setOpen(false)}
        onSection={ui.setSection}
        scrollRef={ui.scrollRef}
        helpOpen={ui.layout.help}
        onHelp={ui.setHelp}
      />
      {collapsed ? (
        <OverviewRail
          sections={sections}
          unanswered={progress.total - progress.answered}
          changed={(props.changed ?? []).filter((mark) => snapshot.answers[mark.item]).length}
          problems={problemsOf(round, snapshot.answers).length}
          onOpen={() => ui.setOpen(true)}
          onSection={ui.openSection}
        />
      ) : null}
    </div>
  );
}

/** The board, with the channel through which an open diagram Compare asks it for a wider stage. */
export function Board(props: ReviewBoardProps) {
  const [compareWide, setCompareWide] = useState(false);
  return (
    <CompareWideContext.Provider value={setCompareWide}>
      <BoardBody {...props} compareWide={compareWide} />
    </CompareWideContext.Provider>
  );
}
