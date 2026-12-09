// living-docs-exempt — spec only; docs/sharing.md is updated in P7.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { MadeLink, ShareApi, ShareList } from './share-client';
import { ShareControl } from './index';

const LINK: MadeLink = { id: 'a1', token: 't', url: 'https://decide.example.com/s/secret' };
const base: ShareList = { available: true, reason: null, code: 'ok', hint: null, publicUrl: 'https://decide.example.com', health: null, shares: [], requests: [] };
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
};

/** A host in memory: what the control asks for and what it is told. */
const host = (start: Partial<ShareList> = {}) => {
  const state: ShareList = { ...base, ...start };
  const api: ShareApi = {
    list: vi.fn(async () => structuredClone(state)),
    create: vi.fn(async (settings) => {
      state.shares = [{ id: LINK.id, access: settings.access ?? 'answer', expiry: settings.expiry ?? { kind: 'never' }, createdAt: 1, opened: 0, lastOpenedAt: null, state: 'active' }];
      return LINK;
    }),
    update: vi.fn(async () => undefined),
    revoke: vi.fn(async () => {
      state.shares = [];
    }),
    regenerate: vi.fn(async () => ({ ...LINK, id: 'a2', url: 'https://decide.example.com/s/new' })),
    allow: vi.fn(async (id) => {
      state.requests = state.requests.filter((ask) => ask.id !== id);
      return LINK;
    }),
    deny: vi.fn(async (id) => {
      state.requests = state.requests.filter((ask) => ask.id !== id);
    }),
    receive: vi.fn(async () => ({ status: 'answered', answered: 2, total: 2, unanswered: 0 }))
  };
  return { api, state };
};
const show = (api: ShareApi, writeText = vi.fn().mockResolvedValue(undefined), storage = memory()) => {
  render(<ShareControl api={api} writeText={writeText} storage={storage} everyMs={60_000} />);
  return { writeText, storage };
};
const press = async (name: RegExp | string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

describe('the Share control', () => {
  it('S1: the panel opens from the button; with no link it offers to make one with the chosen access and expiry, and shows the link made', async () => {
    const { api } = host();
    const { writeText } = show(api);
    await press(/Share/);
    expect(await screen.findByText(/No link yet/)).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: /^Access/ }), { target: { value: 'view' } });
    fireEvent.change(screen.getByRole('combobox', { name: /^Expires/ }), { target: { value: 'days7' } });
    await press('Create link');
    expect(api.create).toHaveBeenCalledExactlyOnceWith({ access: 'view', expiry: { kind: 'days', days: 7 } });
    expect(((await screen.findByLabelText('Share link')) as HTMLInputElement).value).toBe(LINK.url);
    await press('Copy link');
    expect(writeText).toHaveBeenCalledWith(LINK.url);
    expect(await screen.findByText(/Copied/)).toBeTruthy();
  });

  it('S2: a link made in this tab is still shown after the tab reloads; one made elsewhere says it was shown once and offers Regenerate', async () => {
    const { api } = host({ shares: [{ id: LINK.id, access: 'answer', expiry: { kind: 'never' }, createdAt: 1, opened: 2, lastOpenedAt: null, state: 'active' }] });
    const storage = memory();
    storage.setItem('rb-share-links', JSON.stringify({ [LINK.id]: LINK.url }));
    const first = render(<ShareControl api={api} storage={storage} everyMs={60_000} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Share/ })));
    expect(((await screen.findByLabelText('Share link')) as HTMLInputElement).value).toBe(LINK.url);
    expect(screen.getByText('Opened 2 times · last')).toBeTruthy();
    first.unmount();
    render(<ShareControl api={api} storage={memory()} everyMs={60_000} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Share/ })));
    expect(await screen.findByText(/shown once/)).toBeTruthy();
    await press('Regenerate link');
    await waitFor(() => expect(api.regenerate).toHaveBeenCalledWith(LINK.id));
  });

  it('S3: changing access or expiry of an open link goes to the host, and Stop sharing closes it', async () => {
    const { api } = host({ shares: [{ id: LINK.id, access: 'answer', expiry: { kind: 'never' }, createdAt: 1, opened: 0, lastOpenedAt: null, state: 'active' }] });
    show(api);
    await press(/Share/);
    await screen.findByText('Not opened yet');
    await act(async () => fireEvent.change(screen.getByRole('combobox', { name: `Access ${LINK.id}` }), { target: { value: 'view' } }));
    expect(api.update).toHaveBeenCalledWith(LINK.id, { access: 'view' });
    await act(async () => fireEvent.change(screen.getByRole('combobox', { name: `Expires ${LINK.id}` }), { target: { value: 'submit' } }));
    expect(api.update).toHaveBeenCalledWith(LINK.id, { expiry: { kind: 'submit' } });
    await press('Stop sharing');
    expect(api.revoke).toHaveBeenCalledWith(LINK.id);
    expect(await screen.findByText(/No link yet/)).toBeTruthy();
  });

  it('S4: an agent request opens the panel by itself and says what it asks; nothing is made until Allow, and the request is gone after Allow or Deny', async () => {
    const ask = { id: 'r1', access: 'view' as const, expiry: { kind: 'days' as const, days: 7 }, note: 'for the PM', at: 1, state: 'pending' as const, url: null };
    const { api } = host({ requests: [ask, { ...ask, id: 'r2' }] });
    show(api);
    expect(await screen.findAllByText('An agent wants to share this round')).toHaveLength(2);
    expect(screen.getAllByText('View only · expires In 7 days · "for the PM"')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Share/ }).textContent).toContain('2 waiting');
    expect(api.create).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getAllByRole('button', { name: 'Allow' })[0]));
    expect(api.allow).toHaveBeenCalledExactlyOnceWith('r1');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deny' })));
    expect(api.deny).toHaveBeenCalledExactlyOnceWith('r2');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull());
    expect(api.create).not.toHaveBeenCalled();
  });

  it('S5: with no public address the panel says what is missing and three ways to get one (one flag, any tool, a fixed address only if wanted), and offers no form', async () => {
    const { api } = host({ available: false, code: 'no-public-url', reason: 'x' });
    show(api);
    await press(/Share/);
    expect(await screen.findByText(/needs a public address/)).toBeTruthy();
    expect(screen.getByText(/restart the board with --share\. It starts a temporary tunnel \(cloudflared, no account, no domain\)/)).toBeTruthy();
    expect(screen.getByText(/--share-cmd "<command with \{port\}>"/)).toBeTruthy();
    expect(screen.getByText(/Only if you want one address that never changes: you need a domain of your own/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create link' })).toBeNull();
  });

  it('S5b: a tunnel that is already set up is named, with the command to start the board for it, instead of the two ways', async () => {
    const { api } = host({ available: false, code: 'no-public-url', hint: { hostname: 'decide.example.com', port: 4747 } });
    show(api);
    await press(/Share/);
    expect(await screen.findByText(/Your tunnel is set up for https:\/\/decide\.example\.com/)).toBeTruthy();
    expect(screen.getByText(/--public-url https:\/\/decide\.example\.com --port 4747/)).toBeTruthy();
    expect(screen.queryByText(/deciboard tunnel setup --hostname/)).toBeNull();
  });

  it('S5c: two tunnels, and a board that has no link store, each say their own thing', async () => {
    const two = host({ available: false, code: 'two-tunnels' });
    const first = render(<ShareControl api={two.api} storage={memory()} everyMs={60_000} />);
    await press(/Share/);
    expect(await screen.findByText(/one tunnel/)).toBeTruthy();
    first.unmount();
    show(host({ available: false, code: 'no-store' }).api);
    await press(/Share/);
    expect(await screen.findByText(/not available in this board/)).toBeTruthy();
  });

  it('S6: a host that refuses is said in the panel, not thrown', async () => {
    const { api } = host();
    (api.create as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('the host answered 409'));
    show(api);
    await press(/Share/);
    await screen.findByText(/No link yet/);
    await press('Create link');
    expect(await screen.findByText('Could not do that: the host answered 409')).toBeTruthy();
  });

  it('S7: the panel floats and closes like a menu: the Close button, Esc and a press outside; opening it again shows it as it was left', async () => {
    const { api } = host();
    render(
      <div>
        <ShareControl api={api} writeText={vi.fn()} storage={memory()} everyMs={60_000} />
        <p>elsewhere</p>
      </div>
    );
    for (const close of [() => fireEvent.click(screen.getByRole('button', { name: 'Close' })), () => fireEvent.keyDown(document, { key: 'Escape' }), () => fireEvent.pointerDown(screen.getByText('elsewhere'))]) {
      await press(/Share/);
      expect(await screen.findByRole('dialog', { name: 'Share this round' })).toBeTruthy();
      close();
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    await press(/Share/);
    fireEvent.pointerDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('S8: a link shows what it allows as one line and the two choices open from it; a second link is made from "Create another link", then the form folds away', async () => {
    const { api, state } = host({ shares: [{ id: LINK.id, access: 'view', expiry: { kind: 'days', days: 7 }, createdAt: 1, opened: 0, lastOpenedAt: null, state: 'active' }] });
    const storage = memory();
    storage.setItem('rb-share-links', JSON.stringify({ [LINK.id]: LINK.url }));
    render(<ShareControl api={api} storage={storage} everyMs={60_000} />);
    await press(/Share/);
    expect(await screen.findByText('View only · expires In 7 days')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create link' })).toBeNull();
    await press('Create another link');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    await press('Create link');
    expect(api.create).toHaveBeenCalledOnce();
    expect(state.shares).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Create link' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Create another link' })).toBeTruthy();
  });
});

describe('the Share control when the public address stops opening', () => {
  const seen = (state: 'checking' | 'ok' | 'down', reason: string | null = null) => ({ state, checkedAt: Date.UTC(2026, 11, 9, 10, 30), since: 1, reason });

  it('H1: with the address fine the panel says so, with no warning and no dot', async () => {
    const { api } = host({ health: seen('ok') });
    show(api);
    await press(/Share/);
    expect(await screen.findByText(/The address opens from outside \(checked/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('img', { name: 'The link is not reachable' })).toBeNull();
  });

  it('H1b: a new address that has not answered yet says it is being checked, and a new address can take a minute or two: no warning yet', async () => {
    const { api } = host({ health: seen('checking') });
    show(api);
    await press(/Share/);
    expect(await screen.findByText(/Checking that the address opens from outside/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('img', { name: 'The link is not reachable' })).toBeNull();
  });

  it('H2: when the address is down the panel opens by itself with a warning that says what the board sees and what to do (start again, or send a file), and the button carries a dot', async () => {
    const { api } = host({ health: seen('down', 'the address answers HTTP 530, not this board') });
    show(api);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('The link does not open from outside right now');
    expect(alert.textContent).toContain('the address answers HTTP 530, not this board');
    expect(alert.textContent).toContain('send a file instead, with the button below');
    expect(screen.getByRole('link', { name: 'Download the file to send' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'The link is not reachable' })).toBeTruthy();
  });

  it('H3: a host that does not ask its address (health null) shows nothing about it', async () => {
    const { api } = host({ health: null });
    show(api);
    await press(/Share/);
    await screen.findByText(/No link yet/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/opens from outside/)).toBeNull();
  });
});

describe('the Share control when no link can be used: the file', () => {
  const reply = (text: string) => ({ text: async () => text });
  const choose = (files: { text: () => Promise<string> }[]) => fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files } });

  it('F1: the panel offers the file whatever the state of the link: a download of the board (the host route) and a button to load the reply', async () => {
    const { api } = host({ available: false, code: 'no-public-url', reason: 'Start the board with --public-url' });
    show(api);
    await press(/Share/);
    const link = (await screen.findByRole('link', { name: 'Download the file to send' })) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/__rb/answerable');
    expect(link.hasAttribute('download')).toBe(true);
    expect(screen.getByText('Load the reply you got')).toBeTruthy();
    expect(screen.queryByText(/cannot show a live page/)).toBeNull();
  });

  it('F2: the items that need a live page are named, because the file shows only their question and options', async () => {
    const { api } = host();
    render(<ShareControl api={api} storage={memory()} everyMs={60_000} file={{ live: ['UI-1', 'UI-3'] }} />);
    await press(/Share/);
    expect(await screen.findByText(/These items show only their question and options: UI-1, UI-3\./)).toBeTruthy();
  });

  it('F3: a reply that is loaded goes to the host as text, says how many were answered, and tells the board to read the answers again', async () => {
    const { api } = host();
    const onLoaded = vi.fn();
    render(<ShareControl api={api} storage={memory()} everyMs={60_000} file={{ onLoaded }} />);
    await press(/Share/);
    await screen.findByText('Load the reply you got');
    await act(async () => choose([reply('{"deciboard":"reply"}')]));
    expect(api.receive).toHaveBeenCalledExactlyOnceWith('{"deciboard":"reply"}');
    expect(await screen.findByText('Reply loaded: 2 of 2 answered (answered).')).toBeTruthy();
    expect(onLoaded).toHaveBeenCalledOnce();
  });

  it('F4: a reply the host refuses says why, and nothing is reloaded', async () => {
    const { api } = host();
    vi.mocked(api.receive).mockRejectedValueOnce(new Error('That reply answers the round "other", not this one ("logging").'));
    const onLoaded = vi.fn();
    render(<ShareControl api={api} storage={memory()} everyMs={60_000} file={{ onLoaded }} />);
    await press(/Share/);
    await screen.findByText('Load the reply you got');
    await act(async () => choose([reply('{}')]));
    expect(await screen.findByText(/The reply was not loaded: That reply answers the round "other"/)).toBeTruthy();
    expect(onLoaded).not.toHaveBeenCalled();
  });

  it('F5: the panel opens from the left edge of its button, and from the right edge when from the left it would run off the window', async () => {
    const { api } = host();
    show(api);
    await press(/Share/);
    expect(document.querySelector('.rb-share-panel')?.className).toBe('rb-share-panel');
    cleanup();
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ right: window.innerWidth + 200 } as DOMRect);
    show(host().api);
    await press(/Share/);
    expect(document.querySelector('.rb-share-panel')?.className).toContain('rb-share-panel-flip');
    spy.mockRestore();
  });
});
