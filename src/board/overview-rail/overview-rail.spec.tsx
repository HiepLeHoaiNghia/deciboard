import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { OverviewRail } from './index';

const sections = [
  { id: 'arch', label: 'Architecture', count: '1 of 2', done: false },
  { id: 'db', label: 'Database', count: '1 of 1', done: true },
  { id: 'export', label: 'Export', count: '', done: false }
];
const show = (over: Partial<Parameters<typeof OverviewRail>[0]> = {}) => {
  const calls = { onOpen: vi.fn(), onSection: vi.fn() };
  render(<OverviewRail sections={sections} unanswered={1} problems={0} {...calls} {...over} />);
  return calls;
};

describe('the overview rail', () => {
  it('O1: the first button opens the sidebar and says how many items are left; each section button names its section', () => {
    const calls = show({ unanswered: 3 });
    const open = screen.getByRole('button', { name: 'Open the sidebar' });
    expect(open.getAttribute('title')).toContain('3 unanswered');
    expect(open.textContent).toBe('3');
    fireEvent.click(open);
    expect(calls.onOpen).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Database · 1 of 1' }));
    expect(calls.onSection).toHaveBeenCalledExactlyOnceWith('db');
  });

  it('O1: when everything is answered the badge is a tick; problems are badged on the export button only', () => {
    show({ unanswered: 0, problems: 2 });
    expect(screen.getByRole('button', { name: 'Open the sidebar' }).textContent).toBe('✓');
    expect(screen.getByRole('button', { name: /^Export/ }).textContent).toContain('2');
    expect(screen.getByRole('button', { name: 'Architecture · 1 of 2' }).textContent).toBe('1');
  });

  it('O2: items that changed since they were answered count as left, in the words "left" (they are not unanswered)', () => { // living-docs-exempt — spec
    show({ unanswered: 1, changed: 2 });
    const open = screen.getByRole('button', { name: 'Open the sidebar' });
    expect(open.textContent).toBe('3');
    expect(open.getAttribute('title')).toContain('3 left');
  });

  it('O2: a changed item alone keeps the tick away; with none changed the tick is back', () => {
    const { unmount } = render(<OverviewRail sections={sections} unanswered={0} changed={1} problems={0} onOpen={vi.fn()} onSection={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Open the sidebar' }).textContent).toBe('1');
    unmount();
    render(<OverviewRail sections={sections} unanswered={0} changed={0} problems={0} onOpen={vi.fn()} onSection={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Open the sidebar' }).textContent).toBe('✓');
  });
});
