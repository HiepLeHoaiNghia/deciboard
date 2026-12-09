// living-docs-exempt — this repo has no docs/features; docs/export.md and docs/board-help.md are updated in the same change.
import { type ReactNode, useEffect, useRef } from 'react';

import { useMessages } from '../i18n';
import { Icon, ICONS } from '../shared';

/**
 * A dialog for the export of the answers (the JSON to copy or download, the Markdown and the HTML record), opened from the menu so it is one
 * press away and not at the foot of a long sidebar. What it shows is given to it, so the menu knows nothing of the export. It stands in the
 * middle of the window, so it is whole wherever the person has put the menu and whatever the width. Esc, its close button and a press outside close it.
 */
export function ExportDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const m = useMessages();
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    box.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    // A press on the menu is the menu's own (its Export button closes the dialog); anywhere else outside the dialog closes it.
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !box.current?.contains(event.target) && !(event.target instanceof Element && event.target.closest('.rb-fab'))) onClose();
    };
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside);
    };
  }, [onClose]);
  return (
    <div className='rb-fab-dialog' role='dialog' aria-label={m.exportLabel} tabIndex={-1} ref={box}>
      <header className='rb-fab-dialog-head'>
        <b>{m.exportLabel}</b>
        <button type='button' className='rb-ib' aria-label={m.shareClose} onClick={onClose}>
          <Icon path={ICONS.close} />
        </button>
      </header>
      {children}
    </div>
  );
}
