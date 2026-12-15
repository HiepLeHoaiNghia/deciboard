import { useMessages } from '../i18n';
import { Icon, ICONS } from '../shared';
import type { Section } from '../sections';

type Props = {
  sections: Section[];
  unanswered: number;
  /** Answered items that changed since they were answered and wait for Keep my answer: they are left too, as in the item rail. living-docs-exempt — docs/item-rail.md */
  changed?: number;
  problems: number;
  onOpen: () => void;
  onSection: (id: string) => void;
};

export function OverviewRail({ sections, unanswered, changed = 0, problems, onOpen, onSection }: Props) {
  const m = useMessages();
  const left = unanswered + changed;
  return (
    <nav className='rb-rail' aria-label={m.railLabel}>
      <button
        type='button'
        className='rb-ib'
        data-focus='rail'
        aria-label={m.openSidebar}
        aria-expanded='false'
        title={m.openSidebarTitle(left === 0 ? m.everyAnswered : changed > 0 ? m.nLeft(left) : m.nUnanswered(left))}
        onClick={onOpen}
      >
        <Icon path={ICONS.open} />
        {left > 0 ? (
          <span className='rb-badge'>{left}</span>
        ) : (
          <span className='rb-badge' data-kind='ok'>
            ✓
          </span>
        )}
      </button>
      <i className='rb-rsep' />
      {sections.map((section, at) => {
        const label = `${section.label} · ${section.count}`;
        const blocked = section.id === 'export' && problems > 0;
        return (
          <button
            key={section.id}
            type='button'
            className='rb-ib'
            data-done={section.done ? '' : undefined}
            aria-label={label}
            title={label}
            onClick={() => onSection(section.id)}
          >
            {section.id === 'export' ? <Icon path={ICONS.download} /> : <b>{at + 1}</b>}
            {blocked ? (
              <span className='rb-badge' data-kind='problem'>
                {problems}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
