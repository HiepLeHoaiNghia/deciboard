import { useMessages } from '../i18n';

/** The first control of a narrow board: it shows or hides the page (or the diagram) above the sidebar. */
export function PageToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const m = useMessages();
  return (
    <button type='button' className='rb-btn rb-stage-toggle' aria-expanded={open} onClick={onToggle}>
      {open ? m.hidePage : m.showPage}
    </button>
  );
}
