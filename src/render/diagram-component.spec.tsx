import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EditorialDiagram } from './EditorialDiagram';

describe('EditorialDiagram Component (E2E Journeys & Archify Features)', () => {
  it('E2E Journey 1: renders diagram, brand badges, and triggers node click', () => {
    const dsl = `
      flow [LR]
      Gateway -> *Auth: JWT
      Gateway -> [(PostgresDB)]
    `;
    const onClick = vi.fn();

    render(<EditorialDiagram dsl={dsl} onNodeClick={onClick} selectedNodeId="Auth" />);

    const container = screen.getByTestId('editorial-diagram');
    expect(container).toBeDefined();

    // Verifies trace motion animation class is applied to active edge
    expect(container.innerHTML).toContain('deci-trace-active');

    // Verifies brand glyph badge is rendered
    expect(container.innerHTML).toContain('DB');
    expect(container.innerHTML).toContain('C-5 -7 5 -7');

    // Find a node group and click it
    const nodeEl = container.querySelector('[data-node-id="Auth"]');
    expect(nodeEl).not.toBeNull();
    if (nodeEl) {
      fireEvent.click(nodeEl);
      expect(onClick).toHaveBeenCalledWith('Auth');
    }
  });

  it('an accent edge (=>) is animated with nothing selected, and a plain edge is not', () => {
    render(<EditorialDiagram dsl={'flow [LR]\nA => B\nB -> C'} />);
    const paths = Array.from(screen.getByTestId('editorial-diagram').querySelectorAll('path[marker-end]'));
    expect(paths.map((path) => path.getAttribute('class'))).toEqual(['deci-trace-active', null]);
  });

  it('Archify Canvas Feature: zoom in, zoom out, and reset toolbar controls', () => {
    const dsl = 'flow [LR]\nNodeA -> NodeB';
    render(<EditorialDiagram dsl={dsl} />);

    const zoomInBtn = screen.getByLabelText('Zoom in');
    const zoomOutBtn = screen.getByLabelText('Zoom out');
    const resetBtn = screen.getByLabelText('Reset zoom');

    expect(zoomInBtn).toBeDefined();
    expect(zoomOutBtn).toBeDefined();
    expect(resetBtn).toBeDefined();

    fireEvent.click(zoomInBtn);
    fireEvent.click(zoomOutBtn);
    fireEvent.click(resetBtn);

    const viewport = screen.getByTestId('editorial-diagram').querySelector('.deci-diagram-viewport');
    expect(viewport?.getAttribute('style')).toContain('scale(1)');
  });

  it('E2E Journey 3: displays graceful error notice for malformed syntax without nodes', () => {
    const malformed = 'flow [LR]\n# no nodes here';
    render(<EditorialDiagram dsl={malformed} />);

    expect(screen.getByText('⚠️ Diagram Syntax Notice')).toBeDefined();
    expect(screen.queryByTestId('editorial-diagram')).toBeNull();
  });

  it('E2E Journey 4: renders empty without crash when dsl is empty', () => {
    const { container } = render(<EditorialDiagram dsl="" />);
    expect(container.firstChild).toBeNull();
  });

  it('D1: zooming out stops at 1:1, so the labels are never drawn smaller than they were made', () => {
    render(<EditorialDiagram dsl={'flow [LR]\nNodeA -> NodeB'} />);
    for (let times = 0; times < 6; times += 1) fireEvent.click(screen.getByLabelText('Zoom out'));
    const viewport = screen.getByTestId('editorial-diagram').querySelector('.deci-diagram-viewport');
    expect(viewport?.getAttribute('style')).toContain('scale(1)');
    expect(screen.getByTestId('editorial-diagram').innerHTML).not.toContain('max-width: 860px');
  });
});
