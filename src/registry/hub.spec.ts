// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { startHub } from './hub';
import { type BoardEntry, createRegistry, type Registry } from './registry';

const entry = (over: Partial<BoardEntry> = {}): BoardEntry => ({
  id: 'b1',
  roundId: 'fx1',
  title: 'Pick an API style',
  project: '/work/alpha',
  roundPath: '/work/alpha/round.json',
  pid: process.pid,
  port: 4801,
  url: 'http://127.0.0.1:4801/__rb/',
  startedAt: Date.now(),
  updatedAt: Date.now(),
  answered: 0,
  total: 3,
  ...over
});

type Reply = { status: number; text: string };
const get = (url: string, headers: Record<string, string> = {}): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const req = request(url, { headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (part: Buffer) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid;

describe('the hub', () => {
  let dir: string;
  let registry: Registry;
  const closers: (() => Promise<void>)[] = [];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-hub-'));
    registry = createRegistry(dir);
  });
  afterEach(async () => {
    await Promise.all(closers.splice(0).map((close) => close()));
    rmSync(dir, { recursive: true, force: true });
  });
  const start = async (options: Partial<Parameters<typeof startHub>[0]> = {}) => {
    const hub = await startHub({ registry, port: 0, ...options });
    closers.push(hub.close);
    return hub;
  };

  it('H1: the index lists every project as a heading and every board as a link to its own address', async () => {
    registry.register(entry({ id: 'a', title: 'Pick an API style', project: '/work/alpha', port: 4801, url: 'http://127.0.0.1:4801/__rb/' }));
    registry.register(entry({ id: 'b', title: 'Choose the schema', project: '/work/beta', port: 4802, url: 'http://127.0.0.1:4802/__rb/' }));
    registry.register(entry({ id: 'c', title: 'Second alpha board', project: '/work/alpha', port: 4803, url: 'http://127.0.0.1:4803/__rb/' }));
    const hub = await start();
    const page = await get(hub.url);
    expect(page.status).toBe(200);
    expect(page.text).toContain('alpha');
    expect(page.text).toContain('beta');
    expect(page.text.match(/<h2[^>]*>[^<]*alpha/g)).toHaveLength(1);
    for (const title of ['Pick an API style', 'Choose the schema', 'Second alpha board']) expect(page.text).toContain(title);
    for (const url of ['http://127.0.0.1:4801/__rb/', 'http://127.0.0.1:4802/__rb/', 'http://127.0.0.1:4803/__rb/']) {
      expect(page.text).toContain(`href="${url}"`);
    }
  });

  it('H1: a title with markup is shown as text, not run', async () => {
    registry.register(entry({ title: '<img src=x onerror=alert(1)>' }));
    const hub = await start();
    const page = await get(hub.url);
    expect(page.text).not.toContain('<img src=x');
    expect(page.text).toContain('&lt;img src=x');
  });

  it('H2: /api/boards returns the same boards as JSON with their derived status', async () => {
    registry.register(entry({ id: 'wait' }));
    registry.register(entry({ id: 'done', answered: 3 }));
    registry.register(entry({ id: 'gone', pid: deadPid() }));
    const hub = await start();
    const api = await get(`${hub.url}api/boards`);
    expect(api.status).toBe(200);
    const body = JSON.parse(api.text) as { waiting: number; boards: { id: string; status: string }[] };
    expect(body.boards.map((board) => `${board.id}:${board.status}`)).toEqual(['wait:waiting', 'done:answered', 'gone:stopped']);
    expect(body.waiting).toBe(1);
  });

  it('H3: the header and the tab title say how many boards wait for the person', async () => {
    registry.register(entry({ id: 'a' }));
    registry.register(entry({ id: 'b' }));
    registry.register(entry({ id: 'c', answered: 3 }));
    const hub = await start();
    const page = await get(hub.url);
    expect(page.text).toContain('2 waiting for you');
    expect(page.text).toMatch(/<title>[^<]*2 waiting/);
    registry.update('a', { answered: 3, updatedAt: Date.now() });
    expect((await get(hub.url)).text).toContain('1 waiting for you');
  });

  it('H4: it answers only to 127.0.0.1 and localhost on its own port', async () => {
    registry.register(entry());
    const hub = await start();
    expect((await get(hub.url, { host: 'evil.example' })).status).toBe(403);
    expect((await get(`${hub.url}api/boards`, { host: 'evil.example:80' })).status).toBe(403);
    expect((await get(hub.url, { host: `localhost:${hub.port}` })).status).toBe(200);
    expect(hub.url.startsWith('http://127.0.0.1:')).toBe(true);
  });

  it('H5: what the registry says now is what the next request shows', async () => {
    registry.register(entry({ id: 'a' }));
    const hub = await start();
    expect(JSON.parse((await get(`${hub.url}api/boards`)).text).boards[0].status).toBe('waiting');
    registry.update('a', { answered: 3, updatedAt: Date.now() });
    expect(JSON.parse((await get(`${hub.url}api/boards`)).text).boards[0].status).toBe('answered');
    registry.unregister('a');
    expect(JSON.parse((await get(`${hub.url}api/boards`)).text).boards).toEqual([]);
  });

  it('the hub says where it is, so a board can print its address, and forgets that when it closes', async () => {
    const hub = await start();
    expect(registry.hubUrl()).toBe(`http://127.0.0.1:${hub.port}/`);
    await hub.close();
    closers.splice(0);
    expect(registry.hubUrl()).toBeUndefined();
  });

  it('N1: it sends no notification unless asked to', async () => {
    const sent: string[] = [];
    await start({ notify: undefined, pollMs: 20 });
    registry.register(entry({ id: 'late', title: 'Late board' }));
    await pause(150);
    expect(sent).toEqual([]);
  });

  it('N2: with the switch on, a board that registers after the start is announced once, and the boards that were already there are not', async () => {
    registry.register(entry({ id: 'before', title: 'Already there' }));
    const sent: string[] = [];
    await start({ notify: (title) => void sent.push(title), pollMs: 20 });
    await pause(80);
    expect(sent).toEqual([]);
    registry.register(entry({ id: 'late', title: 'Late board' }));
    await pause(150);
    expect(sent).toEqual(['Late board']);
    registry.update('late', { answered: 1, updatedAt: Date.now() });
    await pause(100);
    expect(sent).toEqual(['Late board']);
  });

  it('N2: a board that is already answered when it first shows up is not announced', async () => {
    const sent: string[] = [];
    await start({ notify: (title) => void sent.push(title), pollMs: 20 });
    registry.register(entry({ id: 'done', title: 'Done already', answered: 3 }));
    await pause(120);
    expect(sent).toEqual([]);
  });

  it('H6: with a registry folder that cannot be written it still starts and shows an empty list', async () => {
    const blocked = join(dir, 'a-file');
    writeFileSync(blocked, 'x');
    const hub = await startHub({ registry: createRegistry(join(blocked, 'home')), port: 0 });
    closers.push(hub.close);
    const api = await get(`${hub.url}api/boards`);
    expect(api.status).toBe(200);
    expect(JSON.parse(api.text).boards).toEqual([]);
  });
});
