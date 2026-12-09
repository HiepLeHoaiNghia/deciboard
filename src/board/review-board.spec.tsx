// living-docs-exempt — spec only; docs/revision-requests.md and docs/export.md are updated in the same change.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Feedback } from '../core/feedback';
import ownerR3 from '../core/fixtures/owner-r3.json';
import { rounds } from '../core/fixtures/rounds';
import type { Answers, Round } from '../core/round-types';

import { ReviewBoard } from './review-board';

const round = rounds[0] as Round;
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};

const show = (props: Partial<Parameters<typeof ReviewBoard>[0]> = {}) =>
  render(<ReviewBoard round={round} target='/page.html' layoutStorage={memory()} {...props} />);
const item = (id: string) => document.querySelector(`[data-item="${id}"]`) as HTMLElement;
const choose = (id: string, label: RegExp) => fireEvent.click(within(item(id)).getByRole('radio', { name: label }));
const openAll = () =>
  document.querySelectorAll('details.rb-section').forEach((d) => ((d as HTMLDetailsElement).open = true));

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});

describe('the round', () => {
  it('shows the title, the how-to line and the progress', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: round.title })).toBeTruthy();
    expect(screen.getByText(round.how)).toBeTruthy();
    expect(screen.getByText('0 of 17 answered')).toBeTruthy();
  });

  it('frames the target page, titled for a screen reader', () => {
    show();
    const frame = screen.getByTitle('Page under review') as HTMLIFrameElement;
    expect(frame.getAttribute('src')).toBe('/page.html');
  });

  it('gives the pressed Show me and the selected item the accent of the outline: the default, or the round’s (Phase 4c)', () => {
    const first = show();
    const accent = () => (document.querySelector('.rb-root') as HTMLElement).style.getPropertyValue('--rb-show');
    expect(accent()).toBe('#0b57d0');
    first.unmount();
    show({ round: { ...round, highlight: { color: '#1d6f42' } } });
    expect(accent()).toBe('#1d6f42');
  });

  it('groups the items under their headings, each with its how-to line and a count', () => {
    show();
    for (const group of round.groups) {
      const section = document.querySelector(`[data-section="${group.id}"]`) as HTMLElement;
      expect(section.textContent).toContain(group.label);
      expect(section.textContent).toContain(group.how);
      expect(section.textContent).toMatch(/0 of \d+ answered/);
    }
    expect(document.querySelector('[data-section="questions"]')?.textContent).toContain('0 of 9 answered');
  });

  it('puts every item under its own group', () => {
    show();
    for (const entry of round.items) {
      expect(item(entry.id).closest('[data-section]')?.getAttribute('data-section')).toBe(entry.group);
    }
  });

  it('is themed by the prop and by nothing else when it is left out', () => {
    const { container, rerender } = show({ theme: 'dark' });
    expect(container.querySelector('.rb-root')?.getAttribute('data-theme')).toBe('dark');
    rerender(<ReviewBoard round={round} target='/p' layoutStorage={memory()} />);
    expect(container.querySelector('.rb-root')?.hasAttribute('data-theme')).toBe(false);
  });
});

describe('an item', () => {
  it('shows the question, Show me with where it applies, the example and the On the screen line', () => {
    show();
    const o1 = item('O-1');
    const first = round.items[0];
    expect(within(o1).getByText(first.question)).toBeTruthy();
    expect(within(o1).getByRole('button', { name: 'Show me' })).toBeTruthy();
    expect(o1.textContent).toContain(first.where);
    expect(o1.querySelector('details.rb-details')?.textContent).toContain(`Example ${first.example}`);
    expect(o1.querySelector('details.rb-details')?.textContent).toContain(`What changes on screen ${first.onScreen}`);
  });

  it('has one radio per option and No preference, the recommended one tagged', () => {
    show();
    const radios = within(item('O-1')).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(within(item('O-1')).getAllByText('Recommended')).toHaveLength(1);
    expect(within(item('O-1')).getByRole('radio', { name: /Wait for me.*Recommended/ })).toBeTruthy();
    expect(within(item('O-1')).getByRole('radio', { name: round.noPreference })).toBeTruthy();
  });

  it('preselects nothing in a new round', () => {
    show();
    openAll();
    const checked = screen.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked);
    expect(checked).toEqual([]);
    expect(screen.getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked)).toEqual([]);
  });

  it('groups its options in a fieldset named for the item', () => {
    show();
    expect(within(item('O-1')).getByRole('group', { name: /Your answer to O-1/ })).toBeTruthy();
  });
});

describe('answering', () => {
  it('records the choice, moves the progress and tells the host', () => {
    const onAnswers = vi.fn();
    show({ onAnswers });
    choose('O-1', /Wait for me/);
    expect((within(item('O-1')).getByRole('radio', { name: /Wait for me/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('1 of 17 answered')).toBeTruthy();
    expect(document.querySelector('[data-section="questions"]')?.textContent).toContain('1 of 9 answered');
    const given = onAnswers.mock.lastCall?.[0] as Answers;
    expect(given['O-1']).toMatchObject({ answer: 'wait', note: '' });
  });

  it('I1: answering an item changes its status on the item rail and the count of what is left', () => {
    show();
    const entry = () => document.querySelector('[data-id="O-1"]') as HTMLElement;
    expect(entry().getAttribute('data-status')).toBe('unanswered');
    expect(screen.getByText('17 left')).toBeTruthy();
    choose('O-1', /Wait for me/);
    expect(entry().getAttribute('data-status')).toBe('answered');
    expect(screen.getByText('16 left')).toBeTruthy();
  });

  it('I2: pressing an item of a group that is closed opens that group and marks the card as the current one', () => {
    show();
    const away = round.items.find((candidate) => candidate.group !== round.groups[0].id) ?? round.items[0];
    const section = () => document.querySelector(`details[data-section="${away.group}"]`) as HTMLDetailsElement;
    expect(section().open).toBe(false);
    fireEvent.click(document.querySelector(`[data-id="${away.id}"]`) as HTMLElement);
    expect(section().open).toBe(true);
    expect(item(away.id).getAttribute('data-current')).toBe('true');
    expect(document.querySelector(`[data-id="${away.id}"]`)?.getAttribute('aria-current')).toBe('true');
  });

  it('I3: the item rail is shown while the sidebar is open and goes with it when the sidebar is collapsed', () => {
    show();
    expect(document.querySelector('.rb-irail')).not.toBeNull();
    fireEvent.click(screen.getByTitle('Collapse sidebar to a thin rail'));
    expect(document.querySelector('.rb-irail')).toBeNull();
  });

  const reasonBox = (id: string, name: string) => within(item(id)).getByRole('checkbox', { name });
  it('B1: Request change on a card records the request as a draft, keeps the answer, and the rail and the card say change', () => {
    const onFeedback = vi.fn();
    show({ onFeedback });
    choose('O-1', /Wait for me/);
    fireEvent.click(within(item('O-1')).getByRole('button', { name: /Request change/ }));
    fireEvent.click(reasonBox('O-1', 'Unclear wording'));
    const [feedback, revised] = onFeedback.mock.lastCall as [Feedback[], string[]];
    expect(feedback).toHaveLength(1);
    expect(feedback[0]).toMatchObject({ item: 'O-1', kind: 'revision', reasons: ['Unclear wording'] });
    expect(revised).toEqual([]);
    expect((within(item('O-1')).getByRole('radio', { name: /Wait for me/ }) as HTMLInputElement).checked).toBe(true);
    expect(document.querySelector('[data-id="O-1"]')?.getAttribute('data-status')).toBe('revision');
    expect(item('O-1').textContent).toContain('↻ Change · 1 reason');
    expect(screen.getByText('1 of 17 answered')).toBeTruthy();
  });

  it('B2: an item marked Revised shows the badge, and answering it again takes the badge away', () => {
    const onFeedback = vi.fn();
    show({ initialRevised: ['O-1'], onFeedback });
    expect(item('O-1').textContent).toContain('Revised');
    choose('O-1', /Wait for me/);
    expect(item('O-1').textContent).not.toContain('Revised');
    expect((onFeedback.mock.lastCall as [Feedback[], string[]])[1]).toEqual([]);
  });

  it('B3: a request can be withdrawn with its button, and then the item is an ordinary one again, and its options are open', () => {
    const onFeedback = vi.fn();
    show({ onFeedback });
    fireEvent.click(within(item('O-1')).getByRole('button', { name: /Request change/ }));
    expect(document.querySelector('[data-id="O-1"]')?.getAttribute('data-status')).toBe('revision');
    fireEvent.click(within(item('O-1')).getByRole('button', { name: 'Withdraw the request' }));
    expect((onFeedback.mock.lastCall as [Feedback[], string[]])[0]).toEqual([]);
    expect(document.querySelector('[data-id="O-1"]')?.getAttribute('data-status')).toBe('unanswered');
  });

  it('B4: the two Decided buttons wait for a choice; a change request locks the options, and withdrawing opens them again', () => {
    show();
    const card = () => item('O-1');
    const button = (name: RegExp) => within(card()).getByRole('button', { name }) as HTMLButtonElement;
    expect(button(/Decided$/).disabled).toBe(true);
    expect(button(/Decided \+ note/).disabled).toBe(true);
    expect(button(/Request change/).disabled).toBe(false);
    expect(within(card()).getByText(/Choose one of the options first/, { selector: 'p' })).toBeTruthy();
    expect([button(/Decided$/), button(/Decided \+ note/), button(/Request change/)].every((entry) => entry.getAttribute('aria-pressed') === 'false')).toBe(true);
    choose('O-1', /Wait for me/);
    expect(button(/Decided$/).disabled).toBe(false);
    expect(button(/Decided$/).getAttribute('aria-pressed')).toBe('true');
    expect(button(/Decided \+ note/).disabled).toBe(false);
    fireEvent.click(button(/Request change/));
    expect(card().getAttribute('data-locked')).toBe('true');
    const radios = within(card()).getAllByRole('radio') as HTMLInputElement[];
    expect(radios.every((radio) => radio.matches(':disabled'))).toBe(true);
    expect(radios.find((radio) => radio.checked)).toBeTruthy();
    expect(within(card()).getByText(/options are locked/)).toBeTruthy();
    fireEvent.click(button(/Decided$/));
    expect(card().getAttribute('data-locked')).toBeNull();
    expect((within(card()).getAllByRole('radio') as HTMLInputElement[]).every((radio) => !radio.matches(':disabled'))).toBe(true);
  });

  it('flips an answer in place: one radio checked, the progress unchanged', () => {
    show();
    choose('O-1', /Wait for me/);
    choose('O-1', /Fail/i);
    const checked = within(item('O-1'))
      .getAllByRole('radio')
      .filter((radio) => (radio as HTMLInputElement).checked);
    expect(checked).toHaveLength(1);
    expect(screen.getByText('1 of 17 answered')).toBeTruthy();
  });

  it('counts No preference as an answer', () => {
    show();
    choose('O-2', new RegExp(round.noPreference));
    expect(screen.getByText('1 of 17 answered')).toBeTruthy();
  });

  it('starts from the answers it is given: that card is folded to one line that says what is chosen, and opening it shows the choice', () => {
    const initialAnswers: Answers = { 'O-1': { answer: 'wait', note: '', timestamp: '2026-10-18T00:00:00Z' } };
    show({ initialAnswers });
    expect(screen.getByText('1 of 17 answered')).toBeTruthy();
    expect(within(item('O-1')).getByText(/Chosen: Wait for me/)).toBeTruthy();
    expect(within(item('O-1')).queryByRole('radio')).toBeNull();
    fireEvent.click(within(item('O-1')).getByRole('button', { name: 'Expand O-1' }));
    expect((within(item('O-1')).getByRole('radio', { name: /Wait for me/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('asks for a note when the chosen option needs one, and says so on the field', () => {
    show();
    const c1 = item('C-1');
    expect(within(c1).queryByRole('textbox')).toBeNull();
    choose('C-1', /^Approve(?! with)/);
    fireEvent.click(within(c1).getByRole('button', { name: /Decided \+ note/ }));
    expect(within(c1).getByLabelText(/must apply it/)).toBeTruthy();
    choose('C-1', /with a change/);
    const field = within(c1).getByLabelText(/Note \(required for this answer\)/);
    expect(field.getAttribute('aria-required')).toBe('true');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field, { target: { value: 'rounder corners' } });
    expect(field.getAttribute('aria-invalid')).toBe('false');
  });

  it('keeps the note when the answer is flipped', () => {
    const onAnswers = vi.fn();
    show({ onAnswers });
    choose('C-1', /with a change/);
    fireEvent.change(within(item('C-1')).getByLabelText(/^Note \((optional|required)/), { target: { value: 'wider' } });
    choose('C-1', /^Approve(?! with)/);
    expect((onAnswers.mock.lastCall?.[0] as Answers)['C-1']).toMatchObject({ answer: 'approve', note: 'wider' });
  });

  it('offers Highlight on a component item only, and toggles it', () => {
    show();
    expect(within(item('O-1')).queryByRole('checkbox', { name: /Highlight where/ })).toBeNull();
    const box = within(item('C-1')).getByRole('checkbox', { name: /Highlight where/ }) as HTMLInputElement;
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(box.checked).toBe(false);
  });

  it('marks the item Show me points at as pressed, unmistakably', () => {
    show();
    const button = within(item('O-1')).getByRole('button', { name: 'Show me' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(item('O-1').getAttribute('data-shown')).toBe('true');
    expect(within(item('O-1')).getByText(/Outlined on the page/)).toBeTruthy();
  });
});

describe('conflicts and the export', () => {
  const conflict = () => {
    show();
    openAll();
    choose('C-2', /Reject/);
    choose('O-7', /Yes/);
  };
  // The export lives in a dialog the menu opens: it is opened the first time a test looks at it.
  const exportBox = () => {
    if (!screen.queryByRole('dialog', { name: 'Export' })) fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    return screen.getByRole('dialog', { name: 'Export' });
  };

  it('says what is missing before anything is answered, and exports the unanswered list', () => {
    show();
    openAll();
    expect(within(exportBox()).getByRole('button', { name: 'Copy review.json' })).toBeTruthy();
    expect((within(exportBox()).getByLabelText('review.json') as HTMLTextAreaElement).value).toContain('"unanswered"');
  });

  it('refuses a file while two answers conflict, and names the pair', () => {
    conflict();
    const alert = within(exportBox()).getByRole('alert');
    expect(alert.textContent).toContain('Not exported: two answers conflict');
    expect(alert.textContent).toContain('C-2 = reject and O-7 = yes');
    expect((within(exportBox()).getByRole('button', { name: 'Copy review.json' }) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(
      (within(exportBox()).getByRole('button', { name: 'Download review.json' }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(within(exportBox()).queryByLabelText('review.json')).toBeNull();
  });

  it('marks both items of the pair and names the other one', () => {
    conflict();
    expect(item('O-7').getAttribute('data-conflict')).toBe('true');
    expect(item('C-2').getAttribute('data-conflict')).toBe('true');
    expect(within(item('O-7')).getByText(/Conflicts with C-2/)).toBeTruthy();
    expect(item('O-1').getAttribute('data-conflict')).toBeNull();
  });

  it('shows the conflict in the sidebar head and on the rail count, not only far down in the export', () => {
    conflict();
    expect(screen.getByRole('status', { name: 'Review problems' }).textContent).toContain('conflict');
  });

  it('exports again the moment one of the two is flipped', () => {
    conflict();
    choose('O-7', /No/);
    expect(within(exportBox()).queryByRole('alert')).toBeNull();
    expect((within(exportBox()).getByRole('button', { name: 'Copy review.json' }) as HTMLButtonElement).disabled).toBe(
      false
    );
    expect((within(exportBox()).getByLabelText('review.json') as HTMLTextAreaElement).value).toContain('"O-7"');
  });

  it('refuses while a change request has no note, naming the item', () => {
    show();
    openAll();
    choose('C-1', /with a change/);
    expect(within(exportBox()).getByRole('alert').textContent).toContain('Not exported: a note is required');
    expect(within(exportBox()).getByRole('alert').textContent).toContain('C-1');
  });

  it('copies the json and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    show();
    openAll();
    choose('O-1', /Wait for me/);
    const box = exportBox();
    await act(async () => {
      fireEvent.click(within(box).getByRole('button', { name: 'Copy review.json' }));
    });
    expect(JSON.parse(writeText.mock.lastCall?.[0] as string).answers[0].item).toBe('O-1');
    expect(within(exportBox()).getByRole('status').textContent).toContain('Copied');
  });

  it('downloads review.json', () => {
    const create = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    show();
    openAll();
    fireEvent.click(within(exportBox()).getByRole('button', { name: 'Download review.json' }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it('says how the save is going, from the host', () => {
    show({ saveStatus: { state: 'saved', text: 'Saved to r3.answers.json' } });
    expect(screen.getByText('Saved to r3.answers.json')).toBeTruthy();
  });
});

describe('the round actions', () => {
  it('loads the answers of a finished round from a file', async () => {
    show();
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File([JSON.stringify(ownerR3)], 'owner-r3.json', { type: 'application/json' });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    expect((await screen.findByRole('status', { name: 'Load result' })).textContent).toMatch(
      /Loaded \d+ answers from owner-r3\.json/
    );
    expect(screen.queryByText('0 of 17 answered')).toBeNull();
  });

  it('refuses a file of another round and a file that is not JSON, and changes nothing', async () => {
    show();
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    const send = async (text: string) => {
      await act(async () => {
        fireEvent.change(input, { target: { files: [new File([text], 'x.json')] } });
      });
    };
    await send(JSON.stringify({ round: 'r9', answers: [] }));
    expect((await screen.findByRole('status', { name: 'Load result' })).textContent).toContain('round r9');
    await send('{oops');
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Load result' }).textContent).toContain('not valid JSON')
    );
    expect(screen.getByText('0 of 17 answered')).toBeTruthy();
  });

  it('clears the answers only after a second press', () => {
    show();
    choose('O-1', /Wait for me/);
    const clear = screen.getByRole('button', { name: 'Clear answers' });
    fireEvent.click(clear);
    expect(screen.getByText('1 of 17 answered')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Really clear every answer?' }));
    expect(screen.getByText('0 of 17 answered')).toBeTruthy();
  });

  it('keeps the actions in a small floating menu that is in sight with no help open and no menu to open', () => {
    show();
    const actions = screen.getByRole('toolbar', { name: 'Round actions' });
    expect(within(actions).getByRole('button', { name: 'Clear highlights' })).toBeTruthy();
    expect(within(actions).getByRole('button', { name: 'Clear answers' })).toBeTruthy();
    expect(screen.queryByText('Round', { selector: 'summary' })).toBeNull();
  });

  it('R-persist: the how-to stays open after the board is closed and opened again with the same storage', () => {
    const storage = memory();
    const first = render(<ReviewBoard round={round} target='/page.html' layoutStorage={storage} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show help' }));
    first.unmount();
    render(<ReviewBoard round={round} target='/page.html' layoutStorage={storage} />);
    expect(screen.getByRole('button', { name: 'Hide help' })).toBeTruthy();
  });
});

describe('the sidebar', () => {
  const sidebar = () => document.querySelector('aside.rb-sidebar') as HTMLElement;
  const rootWidth = () =>
    Number.parseInt((document.querySelector('.rb-root') as HTMLElement).style.getPropertyValue('--rb-w'), 10);

  it('offers three width presets as labelled icon buttons, the current one pressed', () => {
    show();
    const group = screen.getByRole('group', { name: 'Sidebar width' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Review wide', 'Balanced', 'Preview wide']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  });

  it('changes the width with a preset, and the pressed mark follows', () => {
    show();
    const balanced = rootWidth();
    fireEvent.click(screen.getByRole('button', { name: 'Review wide' }));
    expect(rootWidth()).toBeGreaterThan(balanced);
    expect(screen.getByRole('button', { name: 'Review wide' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Preview wide' }));
    expect(rootWidth()).toBeLessThan(balanced);
  });

  it('has a divider that takes the keyboard: arrows move 40 px, Home the narrowest, End the widest', () => {
    show();
    const divider = screen.getByRole('separator');
    expect(divider.tabIndex).toBe(0);
    const start = rootWidth();
    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(rootWidth()).toBe(start + 40);
    expect(divider.getAttribute('aria-valuenow')).toBe(String(start + 40));
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    expect(rootWidth()).toBe(start - 40);
    fireEvent.keyDown(divider, { key: 'Home' });
    expect(rootWidth()).toBe(320);
    fireEvent.keyDown(divider, { key: 'End' });
    expect(rootWidth()).toBe(1140);
    expect(screen.getByRole('button', { name: 'Balanced' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('collapses to a thin rail with one button per section and a count, and opens again', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(sidebar().hidden).toBe(true);
    const rail = screen.getByRole('navigation', { name: 'Sidebar, collapsed' });
    const names = within(rail)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(names[0]).toBe('Open the sidebar');
    expect(names.some((name) => name?.includes('Open questions O-1 to O-9') && name.includes('0 of 9 answered'))).toBe(
      true
    );
    expect(names.some((name) => name?.startsWith('Export'))).toBe(false);
    fireEvent.click(within(rail).getByRole('button', { name: 'Open the sidebar' }));
    expect(sidebar().hidden).toBe(false);
    expect(screen.queryByRole('navigation', { name: 'Sidebar, collapsed' })).toBeNull();
  });

  it('opens on the section whose rail button was pressed', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    const rail = screen.getByRole('navigation', { name: 'Sidebar, collapsed' });
    fireEvent.click(within(rail).getByRole('button', { name: /^New components/ }));
    expect((document.querySelector('[data-section="components"]') as HTMLDetailsElement).open).toBe(true);
    expect(sidebar().hidden).toBe(false);
  });

  it('shows the number of unanswered items on the rail', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(screen.getByRole('navigation', { name: 'Sidebar, collapsed' }).textContent).toContain('17');
    fireEvent.click(screen.getByRole('button', { name: 'Open the sidebar' }));
    choose('O-1', /Wait for me/);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(screen.getByRole('navigation', { name: 'Sidebar, collapsed' }).textContent).toContain('16');
  });

  it('keeps the answers and the open sections across a collapse', () => {
    show();
    choose('O-1', /Wait for me/);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open the sidebar' }));
    expect((within(item('O-1')).getByRole('radio', { name: /Wait for me/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('remembers the layout for the next visit', () => {
    const storage = memory();
    const first = show({ layoutStorage: storage });
    fireEvent.click(screen.getByRole('button', { name: 'Review wide' }));
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    first.unmount();
    show({ layoutStorage: storage });
    expect(sidebar().hidden).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Open the sidebar' }));
    expect(screen.getByRole('button', { name: 'Review wide' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('says in a line how to resize, once the help is open', () => {
    show();
    const width = () => screen.getByRole('group', { name: 'Sidebar width' }).parentElement?.textContent;
    expect(width()).not.toMatch(/Drag the divider/);
    fireEvent.click(screen.getByRole('button', { name: 'Show help' }));
    expect(width()).toMatch(/Drag the divider/);
  });
});
