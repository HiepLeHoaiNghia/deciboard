// living-docs-exempt — this repo has no docs/features; docs/board-help.md and the README describe the board.
import { useState } from 'react';

import { EditorialDiagram } from '../../render/EditorialDiagram';
import { useMessages } from '../i18n';

import { CompareView } from './compare-view';
import { MockCompare } from './mock-compare';
import { type Device, type DeviceChoice, PageFrame, screenFor } from './page-frame'; // living-docs-exempt — import
import type { Size } from './responsive-size';
import type { StageConnection, StageModel, StageStatus } from './stage-model';

type DiagramModel = Extract<StageModel, { kind: 'diagram' }>;
/** Which view of an item that has both a diagram and the page the stage shows; the choice is remembered from item to item. */
type View = 'diagram' | 'mock';

/**
 * The diagram of the item in focus, or, on request, the diagrams of two of its options side by side. When there is a page under review
 * the item also has a Mock tab (the page in its frame), where Compare puts the pages of two options side by side.
 */
function DiagramStage({ model, view, onView, choice }: { model: DiagramModel; view: View; onView: (view: View) => void; choice: DeviceChoice }) {
  const m = useMessages();
  const [comparing, setComparing] = useState(false);
  const mock = model.mock && view === 'mock' ? model.mock : null;
  const canCompare = (mock ? model.options.filter((option) => option.previewUrl) : model.options.filter((option) => option.diagram)).length >= 2;
  const pick = (next: View) => {
    setComparing(false);
    onView(next);
  };
  return (
    <div
      className='rb-stage-diagram'
      style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', padding: mock ? '12px 0 0' : '20px 32px', background: 'var(--rb-bg)' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: mock ? '0 32px 8px' : undefined }}>
        <div style={{ flex: 1, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--rb-muted)', fontWeight: 600 }}>
          {m.liveArch} · {model.itemId}
        </div>
        {model.mock ? (
          <div className='rb-stage-tabs' role='tablist' aria-label={m.stageViewLabel}>
            {(['diagram', 'mock'] as const).map((name) => (
              <button key={name} type='button' role='tab' className='rb-btn' aria-selected={(mock ? 'mock' : 'diagram') === name} onClick={() => pick(name)}>
                {name === 'diagram' ? m.tabDiagram : m.tabMock}
              </button>
            ))}
          </div>
        ) : null}
        {canCompare ? (
          <button type='button' className='rb-btn' aria-pressed={comparing} onClick={() => setComparing(!comparing)}>
            {m.compareOptions}
          </button>
        ) : null}
      </div>
      {mock ? (
        comparing && canCompare ? (
          <MockCompare options={model.options} />
        ) : (
          <>
            <PageFrame choice={choice}>
              <iframe ref={mock.frameRef} className='rb-frame' title={m.pageUnderReviewTitle} src={mock.src} onLoad={mock.onLoad} />
            </PageFrame>
            <Status status={mock.status} />
          </>
        )
      ) : comparing && canCompare ? (
        <CompareView options={model.options} />
      ) : (
        <EditorialDiagram
          dsl={model.dsl}
          selectedNodeId={model.selectedNodeId}
          highlightedNodeId={model.highlightedNodeId}
          highlightBadgeText={model.badgeText}
          onNodeClick={model.onNodeClick}
        />
      )}
    </div>
  );
}

const SAYS: Record<StageConnection, 'pageWaiting' | 'pageConnected' | 'pageSilent'> = {
  waiting: 'pageWaiting',
  connected: 'pageConnected',
  silent: 'pageSilent'
};

function Status({ status }: { status: StageStatus }) {
  const m = useMessages();
  return (
    <footer className='rb-status'>
      <span data-state={status.connection} role='status' aria-label={m.pageConnectionLabel} title={m[SAYS[status.connection]]}>
        <i className='rb-dot' />
        {m[SAYS[status.connection]]}
      </span>
      <span role='status' aria-label={m.pageOpenedLabel} className='rb-notice' title={status.notice || undefined}>
        {status.notice}
      </span>
      <span aria-label={m.pageAddressLabel} title={m.pageUnderReviewAt(status.address)}>
        {m.pageUnderReviewAt(status.address)}
      </span>
    </footer>
  );
}

/** The stage: the diagram of the item in focus, a picture, the page under review, or a hint. It draws the model it is given and nothing else. */
export function Stage({ model }: { model: StageModel }) {
  const m = useMessages();
  const [view, setView] = useState<View>('diagram');
  const [device, setDevice] = useState<Device>(null); // living-docs-exempt — docs/board-help.md and the README describe the board
  const [rotated, setRotated] = useState(false);
  const [size, setSize] = useState<Size>({ width: 390, height: 664 });
  const choice: DeviceChoice = {
    device,
    rotated,
    size,
    onDevice: (next) => {
      // Responsive starts from the screen that was on, so dragging goes on from what the person was looking at.
      const now = screenFor({ device, rotated, size });
      if (next === 'responsive' && now) setSize(now);
      setDevice(next);
    },
    onRotate: () => setRotated(!rotated),
    onSize: setSize
  };
  return (
    <main className='rb-stage'>
      {model.kind === 'diagram' ? <DiagramStage model={model} view={view} onView={setView} choice={choice} /> : null}
      {model.kind === 'picture' ? (
        <>
          <div className='rb-picture'>
            <img src={model.image} alt={m.pictureAlt(model.itemId)} />
            <p className='rb-muted'>{m.pictureNote(model.itemId)}</p>
          </div>
          {model.status ? <Status status={model.status} /> : null}
        </>
      ) : null}
      {model.kind === 'frame' ? (
        <>
          <PageFrame choice={choice}>
            <iframe ref={model.frameRef} className='rb-frame' title={m.pageUnderReviewTitle} src={model.src} onLoad={model.onLoad} />
          </PageFrame>
          <Status status={model.status} />
        </>
      ) : null}
      {model.kind === 'empty' ? (
        <div className='rb-stage-diagram' style={{ flex: '1 1 0', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--rb-bg)' }}>
          <p className='rb-muted'>{m.selectItem}</p>
        </div>
      ) : null}
    </main>
  );
}
