import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { item, option, roundOf } from '../../core/lint-test-rounds';

import { ExportPanel } from './index';

const round = roundOf([item('I-1', { options: [option('a'), option('b', 'B', { needsNote: true })] })]);
const at = '2026-11-09T00:00:00.000Z';

describe('the export panel', () => {
  it('O1: with answers it shows review.json and the buttons are on', () => {
    render(<ExportPanel round={round} answers={{ 'I-1': { answer: 'a', note: '', timestamp: at } }} />);
    const box = screen.getByLabelText('review.json') as HTMLTextAreaElement;
    expect(JSON.parse(box.value).answers[0]).toMatchObject({ item: 'I-1', answer: 'a' });
    expect((screen.getByRole('button', { name: 'Copy review.json' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('O1: an answer that needs a note and has none is not exported: the alert says so, there is no JSON, the buttons are off', () => {
    render(<ExportPanel round={round} answers={{ 'I-1': { answer: 'b', note: '', timestamp: at } }} />);
    expect(screen.getByRole('alert').textContent).toContain('Not exported: a note is required.');
    expect(screen.queryByLabelText('review.json')).toBeNull();
    expect((screen.getByRole('button', { name: 'Copy review.json' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Download review.json/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  describe('the record that reads', () => {
    const readBlob = (blob: Blob) =>
      new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsText(blob);
      });
    afterEach(() => vi.restoreAllMocks());

    it('B1: Copy Markdown puts the Markdown record on the clipboard, even where review.json is refused, and says so', async () => {
      const written: string[] = [];
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void written.push(text) }, configurable: true });
      render(<ExportPanel round={round} answers={{ 'I-1': { answer: 'b', note: '', timestamp: at } }} />);
      fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }));
      await waitFor(() => expect(written).toHaveLength(1));
      expect(written[0]).toContain('# Lint fixture');
      expect(written[0]).toContain('I-1');
      expect(written[0]).toContain('(chosen)');
      await waitFor(() => expect(screen.getByText('Copied the Markdown record.')).toBeTruthy());
    });

    it('B1: Download HTML saves one HTML file made on this page: a blob of type text/html with the record', async () => {
      const blobs: Blob[] = [];
      Object.defineProperty(URL, 'createObjectURL', { value: (blob: Blob) => (blobs.push(blob), 'blob:record'), configurable: true, writable: true });
      Object.defineProperty(URL, 'revokeObjectURL', { value: () => undefined, configurable: true, writable: true });
      const clicked: string[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(`${this.download}|${this.href}`);
      });
      render(<ExportPanel round={round} answers={{ 'I-1': { answer: 'a', note: '', timestamp: at } }} />);
      fireEvent.click(screen.getByRole('button', { name: /Download HTML/ }));
      expect(blobs).toHaveLength(1);
      expect(blobs[0].type).toBe('text/html');
      const html = await readBlob(blobs[0]);
      expect(html.startsWith('<!doctype html>')).toBe(true);
      expect(html).toContain('Lint fixture');
      expect(clicked).toEqual(['decision-record.html|blob:record']);
    });

    it('B1: the two buttons are there, are on while review.json is refused, and are named in the language of the round', () => {
      render(<ExportPanel round={round} answers={{ 'I-1': { answer: 'b', note: '', timestamp: at } }} />);
      expect((screen.getByRole('button', { name: 'Copy Markdown' }) as HTMLButtonElement).disabled).toBe(false);
      expect((screen.getByRole('button', { name: /Download HTML/ }) as HTMLButtonElement).disabled).toBe(false);
    });
  });
});
