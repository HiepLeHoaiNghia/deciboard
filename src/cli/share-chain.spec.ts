// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it, vi } from 'vitest';

import type { ShareTunnel, ShareTunnelSpec } from '../tunnel/share-tunnel';

import type { Io } from './io';
import { startTunnelChain } from './share-chain';

const limited = { problem: 'Cloudflare is limiting quick tunnels from your network address (HTTP 429).' };
const working = (url: string): ShareTunnel => ({ url, port: 4747, label: 'fake', stop: vi.fn() });

/** A tunnel starter that answers by the command it is given: undefined command is Cloudflare's. */
const serviceOf = (spec: ShareTunnelSpec): string => (spec.command === undefined ? 'cloudflare' : (['tunnl.gg', 'pinggy'].find((name) => spec.command?.includes(name))?.replace('.', '') ?? 'own'));

const world = (answers: Record<string, ShareTunnel | { problem: string }>, confirm?: Io['confirm']) => {
  const err: string[] = [];
  const asked: string[] = [];
  const started: ShareTunnelSpec[] = [];
  const io = {
    out: () => undefined,
    err: (text: string) => void err.push(text),
    assets: { boardDir: '', pageScript: null },
    openBrowser: () => undefined,
    confirm: confirm && (async (question: string) => { asked.push(question); return confirm(question); }),
    shareTunnel: async (spec: ShareTunnelSpec) => {
      started.push(spec);
      return answers[serviceOf(spec)] ?? { problem: 'nothing answered' };
    }
  } as unknown as Io;
  return { io, err: () => err.join(''), asked, started };
};

describe('the order of tunnel services', () => {
  it('C1: when Cloudflare works nothing else is started or asked', async () => {
    const w = world({ cloudflare: working('https://a.trycloudflare.com') }, async () => true);
    expect(await startTunnelChain({}, 4747, w.io)).toMatchObject({ url: 'https://a.trycloudflare.com' });
    expect(w.started).toHaveLength(1);
    expect(w.asked).toHaveLength(0);
  });

  it('C2: after a 429 a terminal is asked before tunnl.gg, told what it needs and what the person gives up, and it is started only after yes', async () => {
    const w = world({ cloudflare: limited, tunnlgg: working('https://fox-1.tunnl.gg') }, async () => true);
    const result = await startTunnelChain({}, 4747, w.io);
    expect(result).toMatchObject({ url: 'https://fox-1.tunnl.gg' });
    expect(w.asked[0]).toMatch(/tunnl\.gg.*ssh.*warning page/s);
    expect(w.err()).toContain('HTTP 429');
    expect(w.err()).toContain('Using tunnl.gg.');
  });

  it('C3: a service the person declines is never started, and the next one is offered', async () => {
    const w = world({ cloudflare: limited, tunnlgg: working('https://never.tunnl.gg'), pinggy: working('https://abc.free.pinggy.net') }, async (question) => !question.includes('tunnl.gg'));
    expect(await startTunnelChain({}, 4747, w.io)).toMatchObject({ url: 'https://abc.free.pinggy.net' });
    expect(w.started.map((spec) => spec.command?.includes('tunnl.gg'))).not.toContain(true);
    expect(w.asked).toHaveLength(2);
  });

  it('C4: with no terminal nothing is chosen for the person: one attempt, and the message names the flag that asks for another service', async () => {
    const w = world({ cloudflare: limited, tunnlgg: working('https://fox-1.tunnl.gg') });
    const result = await startTunnelChain({}, 4747, w.io);
    expect(w.started).toHaveLength(1);
    expect(result).toEqual({ problem: expect.stringMatching(/HTTP 429.*--share-via tunnlgg \| pinggy/s) });
  });

  it('C5: --share-via tries the named services in order with nothing asked, and stops at the first that works', async () => {
    const w = world({ cloudflare: limited, tunnlgg: working('https://fox-1.tunnl.gg'), pinggy: working('https://never.free.pinggy.net') }, async () => false);
    expect(await startTunnelChain({ via: ['cloudflare', 'tunnlgg', 'pinggy'] }, 4747, w.io)).toMatchObject({ url: 'https://fox-1.tunnl.gg' });
    expect(w.started).toHaveLength(2);
    expect(w.asked).toHaveLength(0);
  });

  it('C6: a command the person wrote is the only attempt; it gets no other service and no advice, and is passed on unchanged', async () => {
    const w = world({ own: { problem: 'error 429 from my relay' } }, async () => true);
    const result = await startTunnelChain({ command: 'mytunnel {port}' }, 4747, w.io);
    expect(result).toEqual({ problem: 'error 429 from my relay' });
    expect(w.started).toEqual([{ command: 'mytunnel {port}' }]);
    expect(w.asked).toHaveLength(0);
  });
});
