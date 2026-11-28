import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CompareView } from './compare-view';
import { CompareWideContext } from './compare-wide';

const jwt = 'flow [LR]\nClient -> Gateway: Bearer JWT\nGateway -> *Auth: Verify\nGateway -> Core: Forward Request';
const session = 'flow [LR]\nClient -> Gateway: Cookie SID\nGateway -> Auth: Session ID\nAuth -> [(RedisCache)]: Query\nGateway -> Core: Forward Request';
const options = [
  { value: 'jwt', label: 'JWT', diagram: jwt },
  { value: 'plain', label: 'No diagram here' },
  { value: 'session', label: 'Session', diagram: session }
];

describe('the compare view', () => {
  it('S2: it shows two diagrams side by side, one choice box for each, the first two options that have a diagram, and the marks they carry', () => {
    render(<CompareView options={options} />);
    expect(screen.getAllByTestId('editorial-diagram')).toHaveLength(2);
    const [left, right] = screen.getAllByRole('combobox') as HTMLSelectElement[];
    expect([left.value, right.value]).toEqual(['jwt', 'session']);
    expect(left.options).toHaveLength(2);
    const marks = [...document.querySelectorAll('.deci-mark')].map((mark) => mark.getAttribute('data-mark'));
    expect(marks).toContain('added');
    expect(marks).toContain('changed');
  });

  it('S3: the summary counts what changed, and says so when there is no difference', () => {
    render(<CompareView options={options} />);
    expect(screen.getByText('2 added, 0 removed, 2 changed')).toBeTruthy();
    const [, right] = screen.getAllByRole('combobox');
    fireEvent.change(right, { target: { value: 'jwt' } });
    expect(screen.getByText('No difference')).toBeTruthy();
    expect(document.querySelectorAll('.deci-mark')).toHaveLength(0);
  });

  it('S3: choosing the other way round turns added into removed', () => {
    render(<CompareView options={options} />);
    const [left, right] = screen.getAllByRole('combobox');
    fireEvent.change(left, { target: { value: 'session' } });
    fireEvent.change(right, { target: { value: 'jwt' } });
    expect(screen.getByText('0 added, 2 removed, 2 changed')).toBeTruthy();
  });

  it('V2: the legend names each mark with its symbol, in words, not only in colour', () => {
    render(<CompareView options={options} />);
    const legend = screen.getByRole('list', { name: 'Marks' });
    expect(legend.textContent).toContain('+ added');
    expect(legend.textContent).toContain('− removed');
    expect(legend.textContent).toContain('~ changed');
  });
});

describe('the compare view and the width of the stage', () => {
  it('S9: it asks the board for a wide stage while it is open and gives it back when it closes', () => {
    const setWide = vi.fn();
    const { unmount } = render(
      <CompareWideContext.Provider value={setWide}>
        <CompareView options={options} />
      </CompareWideContext.Provider>
    );
    expect(setWide.mock.calls).toEqual([[true]]);
    unmount();
    expect(setWide.mock.calls).toEqual([[true], [false]]);
  });
});
