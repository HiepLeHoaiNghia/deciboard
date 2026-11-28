// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { answersFileOf } from '../board/answers-file';
import { item, option, roundOf } from '../core/lint-test-rounds';
import { answersPathOf, writeAnswersFile } from '../host/answers-io';
import { loadRound } from '../host/round-file';
import { createRegistry, type Registry } from '../registry/registry';
import type { Io } from './io';
import { run } from './run';

// Two rules have been promoted to errors for this file only; in the product no rule is promoted yet.
vi.mock('../core/lint-promoted', () => ({ PROMOTED_RULES: ['why-too-long', 'single-option'] }));

describe('deciboard ask with the quality rules', () => {
  let dir: string;
  let registry: Registry;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-ask-lint-'));
    registry = createRegistry(join(dir, 'home'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const write = (name: string, round: unknown) => {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(round));
    return path;
  };
  const answered = async (path: string, answer: string) => {
    const round = await loadRound(path);
    const given = { 'I-1': { answer, note: '', timestamp: '2026-11-07T00:00:00.000Z' } };
    await writeAnswersFile(answersPathOf(path), answersFileOf(round, given, '2026-11-07T00:00:00.000Z'));
  };
  const env = () => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = {
      out: (t) => void out.push(t),
      err: (t) => void err.push(t),
      assets: { boardDir: dir, pageScript: null },
      openBrowser: () => undefined,
      lockDir: mkdtempSync(join(dir, 'locks-')),
      registry
    };
    return { io, out: () => out.join(''), err: () => err.join('') };
  };

  it('A2: a round that only breaks a rule that is a warning is asked as usual: exit 0, the JSON as before, the warning on stderr', async () => {
    const path = write('dup.json', roundOf([item('I-1', { options: [option('a', 'Same'), option('b', 'same')] })]));
    await answered(path, 'a');
    const o = env();
    expect((await run(['ask', path, '--no-open', '--reuse'], o.io)).code).toBe(0);
    const body = JSON.parse(o.out());
    expect(Object.keys(body)).toEqual(expect.arrayContaining(['status', 'roundId', 'decisions']));
    expect(body.status).toBe('answered');
    expect(o.err()).toMatch(/Warning:.*duplicate-option-label/);
  });

  it('A3: a rule promoted to an error refuses the round: every violation at once with its fix, exit 1, no board, no registry line', async () => {
    const path = write('bad.json', roundOf([item('I-1', { why: 'x'.repeat(700) }), item('I-2', { options: [option('a')] })]));
    const o = env();
    const result = await run(['ask', path, '--no-open'], o.io);
    expect(result.code).toBe(1);
    expect(o.err()).toContain('why-too-long');
    expect(o.err()).toContain('single-option');
    expect((o.err().match(/Fix:/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(o.err()).not.toMatch(/^Board:/m);
    expect(o.out()).toBe('');
    expect(registry.list({ now: Date.now() })).toEqual([]);
  });

  it('A3b: the round is not refused for a rule that is only a warning, even next to a promoted one', async () => {
    const path = write('mix.json', roundOf([item('I-1', { why: 'x'.repeat(700), options: [option('a', 'Same'), option('b', 'same')] })]));
    const o = env();
    expect((await run(['ask', path, '--no-open'], o.io)).code).toBe(1);
    expect(o.err()).toContain('why-too-long');
    expect(o.err()).not.toMatch(/Error.*duplicate-option-label/);
  });

  it('A5: the quality check comes before the answered-round guard: a violating round that is also answered is refused for its quality (exit 1), not with exit 4', async () => {
    const path = write('both.json', roundOf([item('I-1', { why: 'x'.repeat(700) })]));
    await answered(path, 'a');
    const o = env();
    expect((await run(['ask', path, '--no-open'], o.io)).code).toBe(1);
    expect(o.err()).toContain('why-too-long');
  });
});
