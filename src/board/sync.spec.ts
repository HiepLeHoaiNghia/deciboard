import { describe, expect, it, vi } from 'vitest';

import type { Answers } from '../core/round-types';

import { en as english } from './i18n/messages-en'; // living-docs-exempt — spec
import { vi as vietnamese } from './i18n/messages-vi';
import { answersClient, createSaver } from './sync';

const T = '2026-10-18T10:00:00.000Z';
const answers = (value: string): Answers => ({ 'O-1': { answer: value, note: '', timestamp: T } });
const defer = () => {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  return { promise, resolve, reject };
};

describe('createSaver', () => {
  it('says saving, then saved to the file', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const states: string[] = [];
    const saver = createSaver(send, (status) => states.push(`${status.state}:${status.text}`), 'r3.answers.json');
    saver.save(answers('a'));
    await saver.idle();
    expect(send).toHaveBeenCalledWith(answers('a'));
    expect(states).toEqual(['saving:Saving…', 'saved:Saved to r3.answers.json']);
  });

  it('never runs two writes at once, and writes only the latest of what came meanwhile', async () => {
    const first = defer();
    const send = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue(undefined);
    const saver = createSaver(send, () => undefined, 'f.json');
    saver.save(answers('a'));
    saver.save(answers('b'));
    saver.save(answers('c'));
    expect(send).toHaveBeenCalledTimes(1);
    first.resolve();
    await saver.idle();
    expect(send.mock.calls.map((call) => (call[0] as Answers)['O-1'].answer)).toEqual(['a', 'c']);
  });

  it('says that nothing was saved, and why, then tries again at the next change', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
    const states: { state: string; text: string }[] = [];
    const saver = createSaver(send, (status) => states.push(status), 'f.json');
    saver.save(answers('a'));
    await saver.idle();
    const failed = states.at(-1);
    expect(failed?.state).toBe('failed');
    expect(failed?.text).toContain('Not saved');
    expect(failed?.text).toContain('disk full');
    saver.save(answers('b'));
    await saver.idle();
    expect(states.at(-1)?.state).toBe('saved');
  });

  it('takes its words from a function when it is given one, so a language chosen later is the one that is used', async () => { // living-docs-exempt — spec
    let words = english;
    const states: string[] = [];
    const saver = createSaver(vi.fn().mockResolvedValue(undefined), (status) => states.push(status.text), 'f.json', () => words);
    saver.save(answers('a'));
    await saver.idle();
    expect(states.at(-1)).toBe('Saved to f.json');
    words = vietnamese;
    saver.save(answers('b'));
    await saver.idle();
    expect(states.at(-1)).toBe('Đã lưu vào f.json');
  });
});

describe('answersClient', () => {
  it('posts the answers as JSON to /__rb/answers and reads the file back', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ answers: [] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ round: 'r3', answers: [] }) });
    const client = answersClient(fetcher as unknown as typeof fetch);
    await client.send(answers('a'));
    expect(fetcher).toHaveBeenCalledWith('/__rb/answers', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answers: answers('a') })
    });
    expect(await client.read()).toEqual({ round: 'r3', answers: [] });
  });

  it("turns a refusal into an error that carries the status and the host's words", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Cannot write x' }) });
    await expect(answersClient(fetcher as unknown as typeof fetch).send(answers('a'))).rejects.toThrow(
      'Cannot write x'
    );
  });
});
