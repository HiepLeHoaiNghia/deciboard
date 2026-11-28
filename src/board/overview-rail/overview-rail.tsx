import { useMessages } from '../i18n';
import { Icon, ICONS } from '../shared';
import type { Section } from '../sections';

type Props = {
  sections: Section[];
  unanswered: number;
  problems: number;
  onOpen: () => void;
  onSection: (id: string) => void;
};

export function OverviewRail({ sections, unanswered, problems, onOpen, onSection }: Props) {
  const m = useMessages();
  return (
    <nav className='rb-rail' aria-label={m.railLabel}>
      <button
        type='button'
        className='rb-ib'
        data-focus='rail'
        aria-label={m.openSidebar}
        aria-expanded='false'
        title={m.openSidebarTitle(unanswered === 0 ? m.everyAnswered : m.nUnanswered(unanswered))}
        onClick={onOpen}
      >
        <Icon path={ICONS.open} />
        {unanswered > 0 ? (
          <span className='rb-badge'>{unanswered}</span>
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
