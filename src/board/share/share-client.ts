// plan: projects/deciboard/plans/share-link (P4). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
export type ShareAccess = 'answer' | 'view';
export type ShareExpiry = { kind: 'never' } | { kind: 'days'; days: number } | { kind: 'submit' };
export type ShareSettings = { access?: ShareAccess; expiry?: ShareExpiry };

export type ShareLink = { id: string; access: ShareAccess; expiry: ShareExpiry; createdAt: number; opened: number; lastOpenedAt: number | null; state: 'active' | 'revoked' | 'expired' };
export type ShareAsk = { id: string; access: ShareAccess; expiry: ShareExpiry; note: string; at: number; state: 'pending' | 'allowed' | 'denied'; url: string | null };
export type ShareList = {
  available: boolean;
  reason: string | null;
  /** Why links cannot be made, as a code the board puts in words. `ok` when they can. */
  code: 'ok' | 'no-store' | 'no-public-url' | 'two-tunnels';
  /** The tunnel the person already set up (`deciboard tunnel setup`), to name in the reminder. */
  hint: { hostname: string; port: number } | null;
  publicUrl: string | null;
  /** What the board saw when it asked its own public address from outside; null when it does not ask. */
  health: { state: 'checking' | 'ok' | 'down'; checkedAt: number | null; since: number; reason: string | null } | null;
  shares: ShareLink[];
  requests: ShareAsk[];
};
export type MadeLink = { id: string; token: string; url: string };
/** What the host says when a reply from a file is loaded. */
export type Received = { status: string; answered: number; total: number; unanswered: number };

/** What the Share control asks of the board's host (the person's own address: `/__rb/shares`). */
export type ShareApi = {
  list: () => Promise<ShareList>;
  create: (settings: ShareSettings) => Promise<MadeLink>;
  update: (id: string, settings: ShareSettings) => Promise<void>;
  revoke: (id: string) => Promise<void>;
  regenerate: (id: string) => Promise<MadeLink>;
  allow: (id: string) => Promise<MadeLink | undefined>;
  deny: (id: string) => Promise<void>;
  /** The text of a reply file (`<round id>.reply.json`) from someone who answered the file of this round. */
  receive: (text: string) => Promise<Received>;
};

export function shareClient(fetcher: typeof fetch = (...args) => fetch(...args)): ShareApi {
  const call = async <T>(path: string, body?: unknown): Promise<T> => {
    const reply = await fetcher(`/__rb/${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const said = (await reply.json().catch(() => ({}))) as T & { error?: string };
    if (!reply.ok) throw new Error(said.error ?? `the host answered ${reply.status}`);
    return said;
  };
  return {
    list: () => call<ShareList>('shares'),
    create: (settings) => call<MadeLink>('shares', settings),
    update: async (id, settings) => void (await call(`shares/${id}`, settings)),
    revoke: async (id) => void (await call(`shares/${id}/revoke`, {})),
    regenerate: (id) => call<MadeLink>(`shares/${id}/regenerate`, {}),
    allow: async (id) => {
      const settled = await call<{ url: string | null; shareId?: string }>(`share-requests/${id}/allow`, {});
      return settled.url && settled.shareId ? { id: settled.shareId, token: '', url: settled.url } : undefined;
    },
    deny: async (id) => void (await call(`share-requests/${id}/deny`, {})),
    receive: async (text) => {
      const reply = await fetcher('/__rb/receive', { method: 'POST', headers: { 'content-type': 'application/json' }, body: text });
      const said = (await reply.json().catch(() => ({}))) as Received & { error?: string };
      if (!reply.ok) throw new Error(said.error ?? `the host answered ${reply.status}`);
      return said;
    }
  };
}
