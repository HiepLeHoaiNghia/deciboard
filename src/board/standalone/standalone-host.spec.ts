// @vitest-environment node
// living-docs-exempt — spec only; docs/sharing.md is updated in the same change.
import { describe, expect, it } from 'vitest';

import { item, roundOf } from '../../core/lint-test-rounds';

import { createStandaloneHost, type Keep } from './standalone-host';

const round = roundOf([item('I-1'), item('I-2')]);
const at = '2026-12-09T10:00:00.000Z';
const memory = (): Keep & { text: () => string | null } => {
  let text: string | null = null;
  return { read: () => text, write: (value) => void (text = value), text: () => text };
};
const choose = (...ids: string[]) => ({ answers: Object.fromEntries(ids.map((id) => [id, { answer: 'a', note: '', timestamp: at }])) });

describe('the host inside the page', () => {
  it('H1: it tells the board it is standalone (no page to frame, nothing to watch, no share control) and starts with nothing answered', () => {
    const host = createStandaloneHost(round, memory(), () => at);
    expect(host.config()).toMatchObject({ round: round.id, mode: 'standalone', frame: '', target: '', pageScript: false, watch: false });
    expect(host.config()).not.toHaveProperty('share');
    expect(host.round()).toBe(round);
    expect(host.answers()).toMatchObject({ status: 'in-progress', submitted: false, answers: [] });
    expect(host.reply()).toBeUndefined();
    expect(host.submitted()).toBe(false);
  });

  it('H2: Submit counts only for a complete round, and changing an answer afterwards takes it back, as on a board served by the host', () => {
    const host = createStandaloneHost(round, memory(), () => at);
    host.save({ ...choose('I-1'), submit: true });
    expect(host.submitted()).toBe(false);
    expect(host.answers().unanswered).toEqual(['I-2']);
    host.save({ ...choose('I-1', 'I-2'), submit: true });
    expect(host.submitted()).toBe(true);
    expect(host.answers().status).toBe('answered');
    host.save({ answers: { ...choose('I-1', 'I-2').answers, 'I-2': { answer: 'b', note: '', timestamp: at } } });
    expect(host.submitted()).toBe(false);
    expect(host.answers().history).toEqual([{ item: 'I-2', from: 'a', to: 'b', at }]);
  });

  it('H3: what was saved comes back in a new page, and the reply is the last body saved, for the round it belongs to', () => {
    const keep = memory();
    const body = { ...choose('I-1', 'I-2'), submit: true };
    createStandaloneHost(round, keep, () => at).save(body);
    const again = createStandaloneHost(round, keep, () => at);
    expect(again.submitted()).toBe(true);
    expect(again.answers().answers.map((entry) => entry.item)).toEqual(['I-1', 'I-2']);
    expect(again.reply()).toEqual({ deciboard: 'reply', version: 1, round: round.id, title: round.title, savedAt: at, body });
  });

  it('H4: text that is not ours, or another round\'s, is ignored; a storage that refuses to write does not stop the answers', () => {
    const other = memory();
    createStandaloneHost({ ...round, id: 'another' }, other, () => at).save(choose('I-1'));
    expect(createStandaloneHost(round, other, () => at).answers().answers).toEqual([]);
    expect(createStandaloneHost(round, { read: () => 'not json', write: () => undefined }, () => at).answers().answers).toEqual([]);
    const refusing = createStandaloneHost(round, { read: () => null, write: () => { throw new Error('quota'); } }, () => at);
    expect(() => refusing.save(choose('I-1'))).not.toThrow();
    expect(refusing.reply()?.body).toEqual(choose('I-1'));
  });

  it('H5: once change requests are sent the round stands as it is until they are taken back, and the reply keeps the body that sent them', () => {
    const host = createStandaloneHost(round, memory(), () => at);
    const asked = { ...choose('I-2'), feedback: [{ item: 'I-1', kind: 'revision', reasons: ['Unclear wording'], note: '', timestamp: at }], submit: true };
    host.save(asked);
    expect(host.answers().status).toBe('revision-requested');
    host.save(choose('I-1', 'I-2'));
    expect(host.answers().status).toBe('revision-requested');
    expect(host.reply()?.body).toEqual(asked);
  });
});
