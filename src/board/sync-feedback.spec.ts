import { describe, expect, it, vi } from 'vitest';

import { answersClient } from './sync';

const at = '2026-11-09T10:00:00.000Z';
const answers = { 'I-1': { answer: 'a', note: '', timestamp: at } };
const feedback = [{ item: 'I-1', kind: 'revision' as const, reasons: ['Other'], note: '', timestamp: at }];

describe('answersClient.send', () => {
  const sent = async (extra?: Parameters<ReturnType<typeof answersClient>['send']>[1]) => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    await answersClient(fetcher).send(answers, extra);
    return JSON.parse((fetcher.mock.calls[0][1] as RequestInit).body as string);
  };

  it('Y1: with feedback and revised it posts all three', async () => {
    expect(await sent({ feedback, revised: ['I-2'] })).toEqual({ answers, feedback, revised: ['I-2'] });
  });

  it('Y1: an empty list is sent too (it is how a request is withdrawn); with nothing to say the body is what it always was', async () => {
    expect(await sent({ feedback: [], revised: [] })).toEqual({ answers, feedback: [], revised: [] });
    expect(await sent()).toEqual({ answers });
  });
});
