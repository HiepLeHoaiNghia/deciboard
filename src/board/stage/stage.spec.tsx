import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Stage, type StageModel } from './index';

const status = { connection: 'connected', notice: 'Opened /pricing', address: '/pricing' } as const;
const models: Record<string, StageModel> = {
  picture: { kind: 'picture', itemId: 'I-1', image: 'data:image/png;base64,AAAA', status },
  frame: { kind: 'frame', frameRef: { current: null }, src: '/pricing', onLoad: () => undefined, status },
  'frame, page silent': { kind: 'frame', frameRef: { current: null }, src: '/pricing', onLoad: () => undefined, status: { ...status, connection: 'silent' } },
  empty: { kind: 'empty' }
};

describe('the stage', () => {
  it.each(Object.entries(models))('G1/G2: %s renders alone and matches its stored snapshot', (_name, model) => {
    const { container } = render(<Stage model={model} />);
    expect(container.innerHTML).toMatchSnapshot();
  });

  it('G1: the frame is titled for a screen reader and gets its address; the footer says what the page did', () => {
    render(<Stage model={models.frame} />);
    expect(screen.getByTitle('Page under review').getAttribute('src')).toBe('/pricing');
    expect(screen.getByLabelText('Page connection').textContent).toContain('Page connected');
    expect(screen.getByLabelText('Page address').textContent).toBe('Page under review: /pricing');
  });

  it('G1: the picture says which answer it comes from; with no footer data there is no footer', () => {
    render(<Stage model={{ kind: 'picture', itemId: 'I-1', image: 'x.png' }} />);
    expect(screen.getByAltText('Picture shown instead of the page for I-1')).toBeTruthy();
    expect(screen.queryByRole('contentinfo')).toBeNull();
  });

  it('S1: a diagram shows its item id and no heading with the question', () => {
    render(<Stage model={{ kind: 'diagram', itemId: 'I-2', dsl: 'flow [LR]\nA -> B', options: [], onNodeClick: vi.fn() }} />);
    expect(screen.getByText(/Live Architecture & Data Flow · I-2/)).toBeTruthy();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('S2: the Compare button is there only when two options have a diagram, and it opens the compare view', () => {
    const two = [
      { value: 'a', label: 'A', diagram: 'flow [LR]\nX -> Y' },
      { value: 'b', label: 'B', diagram: 'flow [LR]\nX -> Z' }
    ];
    const { unmount } = render(<Stage model={{ kind: 'diagram', itemId: 'I-2', dsl: 'flow [LR]\nA -> B', options: [two[0]], onNodeClick: vi.fn() }} />);
    expect(screen.queryByRole('button', { name: 'Compare options' })).toBeNull();
    unmount();
    render(<Stage model={{ kind: 'diagram', itemId: 'I-2', dsl: 'flow [LR]\nA -> B', options: two, onNodeClick: vi.fn() }} />);
    const button = screen.getByRole('button', { name: 'Compare options' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(screen.getAllByTestId('editorial-diagram')).toHaveLength(2);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(screen.getAllByTestId('editorial-diagram')).toHaveLength(1);
  });

  describe('an item with a diagram and a mock page (#52)', () => {
    const mock = { frameRef: { current: null }, src: '/mock-a', onLoad: () => undefined, status };
    const options = [
      { value: 'a', label: 'A', diagram: 'flow [LR]\nX -> Y', previewUrl: '/mock-a' },
      { value: 'b', label: 'B', diagram: 'flow [LR]\nX -> Z', previewUrl: '/mock-b' }
    ];
    const diagram = (extra: Partial<Extract<StageModel, { kind: 'diagram' }>> = {}): StageModel => ({ kind: 'diagram', itemId: 'I-2', dsl: 'flow [LR]\nA -> B', options, onNodeClick: vi.fn(), ...extra });

    it('T1: there are tabs only when there is a page; the diagram is the first view and the Mock tab shows the page with its footer', () => {
      const { unmount } = render(<Stage model={diagram()} />);
      expect(screen.queryByRole('tablist')).toBeNull();
      unmount();
      render(<Stage model={diagram({ mock })} />);
      expect(screen.getByRole('tab', { name: 'Diagram' }).getAttribute('aria-selected')).toBe('true');
      expect(screen.queryByTitle('Page under review')).toBeNull();
      fireEvent.click(screen.getByRole('tab', { name: 'Mock' }));
      expect(screen.getByRole('tab', { name: 'Mock' }).getAttribute('aria-selected')).toBe('true');
      expect(screen.getByTitle('Page under review').getAttribute('src')).toBe('/mock-a');
      expect(screen.getByLabelText('Page address').textContent).toBe('Page under review: /pricing');
      expect(screen.queryByTestId('editorial-diagram')).toBeNull();
    });

    it('T2: the tab that was chosen stays when the stage moves to another item', () => {
      const { rerender } = render(<Stage model={diagram({ mock })} />);
      fireEvent.click(screen.getByRole('tab', { name: 'Mock' }));
      rerender(<Stage model={diagram({ mock, itemId: 'I-3' })} />);
      expect(screen.getByRole('tab', { name: 'Mock' }).getAttribute('aria-selected')).toBe('true');
      expect(screen.getByTitle('Page under review')).toBeTruthy();
    });

    it('T3: Compare on the Mock tab puts the pages of two options side by side, each under its label; on the Diagram tab it still compares diagrams', () => {
      render(<Stage model={diagram({ mock })} />);
      fireEvent.click(screen.getByRole('button', { name: 'Compare options' }));
      expect(screen.getAllByTestId('editorial-diagram')).toHaveLength(2);
      fireEvent.click(screen.getByRole('tab', { name: 'Mock' }));
      expect(screen.getByRole('button', { name: 'Compare options' }).getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(screen.getByRole('button', { name: 'Compare options' }));
      expect(screen.getByTitle('Mock of A').getAttribute('src')).toBe('/mock-a');
      expect(screen.getByTitle('Mock of B').getAttribute('src')).toBe('/mock-b');
      expect(screen.queryByTitle('Page under review')).toBeNull();
    });

    it('T4: with fewer than two option pages the Mock tab has no Compare button', () => {
      render(<Stage model={diagram({ mock, options: [options[0], { value: 'b', label: 'B', diagram: 'flow [LR]\nX -> Z' }] })} />);
      fireEvent.click(screen.getByRole('tab', { name: 'Mock' }));
      expect(screen.queryByRole('button', { name: 'Compare options' })).toBeNull();
    });
  });
});
