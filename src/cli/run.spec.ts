// @vitest-environment node
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { loadRound } from '../host/round-file';
import { run } from './run';

const fixtures = join(import.meta.dirname, '../host/fixtures');
const work = mkdtempSync(join(tmpdir(), 'rb-cli-'));
const good = join(work, 'good.json');
writeFileSync(good, readFileSync(join(fixtures, 'round.json')));
const bad = join(work, 'bad.json');
writeFileSync(
  bad,
  JSON.stringify({
    id: 'x',
    title: 't',
    how: 'h',
    noPreference: 'n',
    groups: [{ id: 'g', label: 'G', how: 'h' }],
    items: [{ id: 'I', group: 'nope' }]
  })
);

const make = () => {
  const out: string[] = [];
  const err: string[] = [];
  const opened: string[] = [];
  return {
    out,
    err,
    opened,
    io: {
      out: (text: string) => void out.push(text),
      err: (text: string) => void err.push(text),
      assets: { boardDir: work, pageScript: null as string | null },
      openBrowser: (url: string) => void opened.push(url)
    }
  };
};

describe('validate', () => {
  it('says the round is valid and exits 0', async () => {
    const o = make();
    expect(await run(['validate', good], o.io)).toEqual({ code: 0 });
    expect(o.out.join('\n')).toContain('fx1');
    expect(o.out.join('\n')).toContain('valid');
  });

  it('lists every fixable error with its path and fix, and exits 1', async () => {
    const o = make();
    expect((await run(['validate', bad], o.io)).code).toBe(1);
    const text = o.err.join('\n');
    expect(text).toContain('$.items[0]');
    expect(text).toContain('fix:');
    expect(text).toMatch(/\d+ problems?/);
  });

  it('names a missing file', async () => {
    const o = make();
    expect((await run(['validate', join(work, 'missing.json')], o.io)).code).toBe(1);
    expect(o.err.join('\n')).toContain('missing.json');
  });
});

describe('schema', () => {
  it('prints the round JSON Schema as JSON', async () => {
    const o = make();
    expect(await run(['schema'], o.io)).toEqual({ code: 0 });
    const schema = JSON.parse(o.out.join(''));
    expect(schema.title).toBe('Review board round');
    expect(schema.properties.items).toBeDefined();
  });
});

describe('arguments', () => {
  it('prints the usage for help and an error with the usage for a bad call', async () => {
    const o = make();
    expect(await run(['--help'], o.io)).toEqual({ code: 0 });
    expect(o.out.join('\n')).toContain('deciboard open');
    const e = make();
    expect((await run(['open'], e.io)).code).toBe(2);
    expect(e.err.join('\n')).toContain('round file');
  });
});

describe('open', () => {
  it('refuses an invalid round before it starts anything, printing the fixable messages', async () => {
    const o = make();
    expect((await run(['open', bad, '--target', 'http://127.0.0.1:1/'], o.io)).code).toBe(1);
    expect(o.err.join('\n')).toContain('fix:');
  });

  it('starts the host, prints the address, opens nothing without --open', async () => {
    const target = createServer((_req, res) => res.end('<body></body>'));
    await new Promise<void>((done) => {
      target.listen(0, '127.0.0.1', done);
    });
    const { port } = target.address() as { port: number };
    const o = make();
    const result = await run(['open', good, '--target', `http://127.0.0.1:${port}/`, '--port', '0'], o.io);
    try {
      expect(result.code).toBe(0);
      expect(o.out.join('\n')).toMatch(/http:\/\/127\.0\.0\.1:\d+\/__rb\//);
      expect(o.out.join('\n')).toContain('good.answers.json');
      expect(o.opened).toEqual([]);
    } finally {
      await result.host?.close();
    }
    const withOpen = make();
    const again = await run(
      ['open', good, '--target', `http://127.0.0.1:${port}/`, '--port', '0', '--open'],
      withOpen.io
    );
    try {
      expect(withOpen.opened).toHaveLength(1);
      expect(withOpen.opened[0]).toMatch(/\/__rb\/$/);
    } finally {
      await again.host?.close();
      await new Promise((done) => {
        target.close(done);
      });
    }
  });

  it('--watch starts the host with watching on and says so; without it the host does not watch and says nothing of it', async () => {
    const target = createServer((_req, res) => res.end('<body></body>'));
    await new Promise<void>((done) => {
      target.listen(0, '127.0.0.1', done);
    });
    const { port } = target.address() as { port: number };
    const config = async (url: string) =>
      (await (await fetch(`${url.replace('/__rb/', '')}/__rb/config`)).json()) as { watch: boolean };
    const watching = make();
    const on = await run(
      ['open', good, '--target', `http://127.0.0.1:${port}/`, '--port', '0', '--watch'],
      watching.io
    );
    const plain = make();
    const off = await run(['open', good, '--target', `http://127.0.0.1:${port}/`, '--port', '0'], plain.io);
    try {
      expect(on.code).toBe(0);
      expect(await config(on.host?.url ?? '')).toMatchObject({ watch: true });
      expect(watching.out.join('\n')).toMatch(/Watch:\s+.*once a second/);
      expect(await config(off.host?.url ?? '')).toMatchObject({ watch: false });
      expect(plain.out.join('\n')).not.toContain('Watch:');
    } finally {
      await on.host?.close();
      await off.host?.close();
      target.closeAllConnections();
      await new Promise((done) => {
        target.close(done);
      });
    }
  });
});

describe('open --wait', () => {
  const apiRound = join(import.meta.dirname, '../../e2e/fixtures/api-style.round.json');

  it('blocks until every item is answered, prints the decisions as JSON, stops the board and leaves no host behind', async () => {
    const roundPath = join(work, 'wait.round.json');
    writeFileSync(roundPath, readFileSync(apiRound));
    const o = make();
    const running = run(['open', roundPath, '--port', '0', '--wait'], o.io);

    let settled = false;
    void running.then(() => {
      settled = true;
    });
    await new Promise((done) => setTimeout(done, 300));
    expect(settled).toBe(false);

    const round = await loadRound(roundPath);
    const given = { 'API-1': { answer: 'graphql', note: '', timestamp: '2026-11-07T00:00:00.000Z' } };
    await writeAnswersFile(answersPathOf(roundPath), answersFileOf(round, given, '2026-11-07T00:00:00.000Z'));

    const result = await running;
    expect(result.code).toBe(0);
    expect(result.host).toBeUndefined();
    const text = o.out.join('');
    const json = text.slice(text.indexOf('{'));
    expect(JSON.parse(json)).toMatchObject({ status: 'answered', decisions: [{ item: 'API-1', answer: 'graphql' }] });
  });

  it('refuses a round that fails the schema instead of waiting forever', async () => {
    const o = make();
    const result = await run(['open', bad, '--port', '0', '--wait'], o.io);
    expect(result.code).toBe(1);
    expect(result.host).toBeUndefined();
  });
});
