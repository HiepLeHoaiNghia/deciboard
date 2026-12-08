// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';

import { fakeProcess, fakeTunnel, type FakeStart, inHome } from '../tunnel/fake-machine';
import { createDeciboardMcpServer } from './server';

type Text = { content: { type: string; text: string }[]; isError?: boolean };

describe('the MCP tools for the Cloudflare tunnel', () => {
  let client: Client;
  afterEach(() => client.close());
  const connect = async (start: FakeStart) => {
    const f = fakeTunnel(start);
    const proc = fakeProcess();
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createDeciboardMcpServer(process.cwd(), undefined, undefined, undefined, undefined, { machine: f.machine, proc }).connect(serverSide);
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientSide);
    return { f, proc, call: async (name: string, args: Record<string, unknown> = {}) => JSON.parse(((await client.callTool({ name, arguments: args })) as Text).content[0].text) as Record<string, any> };
  };

  it('T1: the agent calls setup, it stops at the login with a sentence for the person, and the same call after they logged in finishes', async () => {
    const { f, call } = await connect({ cert: false });
    const first = await call('deciboard_tunnel_setup', { hostname: 'decide.example.com' });
    expect(first.ready).toBe(false);
    expect(first.steps.at(-1)).toMatchObject({ id: 'login', state: 'needs-human', command: 'cloudflared tunnel login' });
    expect(first.next).toContain('Log in to Cloudflare');
    f.files.set(inHome('.cloudflared', 'cert.pem'), 'cert');
    const second = await call('deciboard_tunnel_setup', { hostname: 'decide.example.com' });
    expect(second).toMatchObject({ ready: true, publicUrl: 'https://decide.example.com', port: 4747 });
  });

  it('T2: without an address it asks for one and creates nothing; login:true does the browser step in the same call', async () => {
    const { f, call } = await connect({ cert: true });
    const asked = await call('deciboard_tunnel_setup', {});
    expect(asked.steps.at(-1)).toMatchObject({ id: 'hostname', state: 'needs-input' });
    expect(f.asked.filter((line) => line.startsWith('tunnel'))).toEqual([]);
    const withLogin = await connect({ cert: false });
    expect((await withLogin.call('deciboard_tunnel_setup', { hostname: 'decide.example.com', login: true })).ready).toBe(true);
  });

  it('T3: status says what is set up and running; run starts and stops it, and a start before setup is an error', async () => {
    const { call, proc } = await connect({ cert: true });
    const before = (await client.callTool({ name: 'deciboard_tunnel_run', arguments: { action: 'start' } })) as Text;
    expect(before.isError).toBe(true);
    await call('deciboard_tunnel_setup', { hostname: 'decide.example.com' });
    const started = (await client.callTool({ name: 'deciboard_tunnel_run', arguments: { action: 'start' } })) as Text;
    expect(started.isError).not.toBe(true);
    expect(proc.spawned).toHaveLength(1);
    expect(await call('deciboard_tunnel_status')).toMatchObject({ configured: true, running: true, hostname: 'decide.example.com' });
    expect(((await client.callTool({ name: 'deciboard_tunnel_run', arguments: { action: 'stop' } })) as Text).content[0].text).toContain('Stopped');
  });

  it('T4: the server tells the agent how to use it: ask for the address, tell the person, call again', async () => {
    await connect({});
    expect(client.getInstructions()).toMatch(/call it again with the same arguments/);
  });
});
