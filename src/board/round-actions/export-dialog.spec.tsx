// living-docs-exempt — spec only; docs/export.md and docs/board-help.md are updated in the same change.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../../core/lint-test-rounds';
import { fakeStore } from '../fake-store';

import { RoundActions } from './round-actions';

const round = roundOf([item('I-1')]);
const show = () => render(<RoundActions round={round} store={fakeStore(round)} exportView={<p>the export</p>} />);

describe('the Export button of the menu', () => {
  it('E1: it opens a dialog with the export, and the same button closes it', () => {
    show();
    expect(screen.queryByRole('dialog', { name: 'Export' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(screen.getByRole('dialog', { name: 'Export' }).textContent).toContain('the export');
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(screen.queryByRole('dialog', { name: 'Export' })).toBeNull();
  });

  it('E2: Esc, its close button and a press outside close it; a press inside does not', () => {
    show();
    const open = () => fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    open();
    fireEvent.pointerDown(screen.getByText('the export'));
    expect(screen.getByRole('dialog', { name: 'Export' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Export' })).toBeNull();
    open();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'Export' })).toBeNull();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Export' })).toBeNull();
  });

  it('E3: a menu given nothing to export has no Export button', () => {
    render(<RoundActions round={round} store={fakeStore(round)} />);
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull();
  });
});
