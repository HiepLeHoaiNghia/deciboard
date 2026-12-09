// living-docs-exempt — spec only; docs/revision-requests.md is updated in the same change.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { rounds } from '../../core/fixtures/rounds';
import type { Round } from '../../core/round-types';
import { ReviewBoard } from '../review-board';

import { en } from './messages-en';
import { vi as vietnamese } from './messages-vi';

const round = rounds[0] as Round;
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};
const show = (language?: 'en' | 'vi') => render(<ReviewBoard round={{ ...round, language }} target='/page.html' layoutStorage={memory()} />);
const openAll = () => document.querySelectorAll('details').forEach((d) => ((d as HTMLDetailsElement).open = true));

describe('the language of the board', () => {
  it('M3: with language vi the sidebar, the card, the rail, the stage and the menus speak Vietnamese', () => {
    show('vi');
    openAll();
    const t = vietnamese;
    expect(screen.getByRole('heading', { level: 1, name: round.title })).toBeTruthy();
    expect(screen.getByText(t.progress(0, 17))).toBeTruthy();
    expect(screen.queryByText(en.progress(0, 17))).toBeNull();
    expect(screen.getByRole('button', { name: t.showHelp })).toBeTruthy();
    expect(screen.getByTitle(t.pageUnderReviewTitle)).toBeTruthy();
    expect(screen.getByRole('navigation', { name: t.itemsOfRound })).toBeTruthy();
    expect(screen.getByLabelText(t.unansweredOnly)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: t.showMe }).length).toBeGreaterThan(0);
    expect(screen.getAllByText(t.recommended).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: t.verdictDecided }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: t.verdictNote }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: t.verdictChange }).length).toBeGreaterThan(0);
    expect(screen.getByRole('toolbar', { name: t.roundActionsLabel })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.clearHighlights })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.loadAnswers })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.exportLabel }));
    expect(screen.getByRole('dialog', { name: t.exportLabel })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.copyFile('review.json') })).toBeTruthy();
    expect(document.querySelector('[data-section="questions"]')?.textContent).toContain(t.sectionCount(0, 9));
    expect(document.querySelector('[data-section="export"]')).toBeNull();
  });

  it('M3: the Vietnamese stays in the Vietnamese: the help opens with its own explanation, and the rail counts in words', () => {
    show('vi');
    fireEvent.click(screen.getByRole('button', { name: vietnamese.showHelp }));
    expect(screen.getByRole('button', { name: vietnamese.hideHelp })).toBeTruthy();
    expect(screen.getByText(vietnamese.dragHint)).toBeTruthy();
    const rail = screen.getByRole('navigation', { name: vietnamese.itemsOfRound });
    expect(within(rail).getByText(vietnamese.nLeft(17))).toBeTruthy();
  });

  it('M3: with no language, or en, the words are the English they always were', () => {
    for (const language of [undefined, 'en' as const]) {
      const mounted = show(language);
      openAll();
      expect(screen.getByText(en.progress(0, 17))).toBeTruthy();
      expect(screen.getByRole('button', { name: en.showHelp })).toBeTruthy();
      expect(screen.getByRole('navigation', { name: en.itemsOfRound })).toBeTruthy();
      expect(screen.queryByRole('button', { name: vietnamese.showHelp })).toBeNull();
      mounted.unmount();
    }
  });
});
