// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { item, option, roundOf } from '../../core/lint-test-rounds';

import { type StageInput, stageModelOf } from './stage-model';

const plain = item('I-1', { options: [option('a'), option('b')] });
const drawn = item('I-2', { diagram: 'flow: A -> B', options: [option('a', 'A', { diagram: 'flow: A -> C' }), option('b', 'B')], target: '#svc' });
const round = roundOf([plain, drawn]);
const onChoose = vi.fn();

const input = (over: Partial<StageInput> = {}): StageInput => ({
  round,
  answers: {},
  show: null,
  target: '/page',
  picture: null,
  frame: { ref: { current: null }, src: '/page', onLoad: () => undefined, connection: 'connected', notice: 'opened', address: null },
  onChoose,
  ...over
});

describe('what the stage shows', () => {
  it('M1: the page in a frame when the item in focus has no diagram, with the footer; the address falls back to the target', () => {
    const model = stageModelOf(input());
    expect(model).toMatchObject({ kind: 'frame', src: '/page', status: { connection: 'connected', notice: 'opened', address: '/page' } });
  });

  it('M1b: a picture instead of the page, still with the footer when there is a target', () => {
    const model = stageModelOf(input({ picture: { itemId: 'I-1', image: 'x.png' } }));
    expect(model).toMatchObject({ kind: 'picture', itemId: 'I-1', image: 'x.png', status: { address: '/page' } });
  });

  it('M1c: a picture with no image is not a picture', () => {
    expect(stageModelOf(input({ picture: { itemId: 'I-1' } })).kind).toBe('frame');
  });

  it('M1d: no target and nothing to draw is the empty hint; with no target a picture has no footer', () => {
    expect(stageModelOf(input({ target: '' })).kind).toBe('empty');
    expect(stageModelOf(input({ target: undefined })).kind).toBe('empty');
    expect(stageModelOf(input({ target: '  ', picture: { itemId: 'I-1', image: 'x.png' } }))).toMatchObject({ kind: 'picture', status: undefined });
  });

  it('M1e: the diagram of the item in focus wins over a picture and the page; the chosen option\'s own diagram wins over the item\'s', () => {
    const picture = { itemId: 'I-1', image: 'x.png' };
    expect(stageModelOf(input({ show: { id: 'I-2' }, picture }))).toMatchObject({ kind: 'diagram', itemId: 'I-2', dsl: 'flow: A -> B' });
    const chosen = stageModelOf(input({ show: { id: 'I-2' }, answers: { 'I-2': { answer: 'a', note: '', timestamp: 't' } } }));
    expect(chosen).toMatchObject({ kind: 'diagram', dsl: 'flow: A -> C', selectedNodeId: 'a' });
  });

  it('M1f: with nothing shown the first item is in focus; the target and the badge only appear for the item Show me points at', () => {
    expect(stageModelOf(input()).kind).toBe('frame');
    const shown = stageModelOf(input({ show: { id: 'I-2' } }));
    expect(shown).toMatchObject({ highlightedNodeId: '#svc', badgeText: 'Decision I-2 is about this' });
  });

  it('M1g: a clicked node that matches an option (by value or label, any case) chooses it; one that matches nothing does nothing', () => {
    onChoose.mockClear();
    const model = stageModelOf(input({ show: { id: 'I-2' } }));
    if (model.kind !== 'diagram') throw new Error('expected a diagram');
    model.onNodeClick('B');
    expect(onChoose).toHaveBeenCalledExactlyOnceWith('I-2', 'b');
    model.onNodeClick('nowhere');
    expect(onChoose).toHaveBeenCalledOnce();
  });

  it('M2: the item in focus (the last one chosen an option of) wins over the item Show me last pointed at', () => {
    expect(stageModelOf(input({ show: { id: 'I-2' }, focus: 'I-1' })).kind).toBe('frame');
    expect(stageModelOf(input({ show: { id: 'I-1' }, focus: 'I-2' }))).toMatchObject({ kind: 'diagram', itemId: 'I-2' });
    expect(stageModelOf(input({ focus: null, show: { id: 'I-2' } }))).toMatchObject({ kind: 'diagram', itemId: 'I-2' });
  });

  it('M3: an item with a diagram and a page carries the page as a mock, and its options carry their preview page; without a target there is no mock', () => {
    const mocked = item('I-3', {
      diagram: 'flow: A -> B',
      options: [option('a', 'A', { preview: { url: '/mock-a' } }), option('b', 'B', { preview: { url: '/mock-b' } })]
    });
    const withMock = roundOf([mocked]);
    const model = stageModelOf(input({ round: withMock, show: { id: 'I-3' } }));
    if (model.kind !== 'diagram') throw new Error('expected a diagram');
    expect(model.mock).toMatchObject({ src: '/page', status: { connection: 'connected', address: '/page' } });
    expect(model.options.map((entry) => entry.previewUrl)).toEqual(['/mock-a', '/mock-b']);
    const standalone = stageModelOf(input({ round: withMock, show: { id: 'I-3' }, target: '' }));
    expect(standalone.kind === 'diagram' && standalone.mock).toBeUndefined();
  });

  it('M4: the page is on an origin of its own (an absolute target): a path of a preview is resolved on that origin, not the board\'s', () => {
    const mocked = item('I-3', { diagram: 'flow: A -> B', options: [option('a', 'A', { preview: { url: '/mock-a' } }), option('b', 'B', { preview: { url: 'http://other.example/b' } })] });
    const model = stageModelOf(input({ round: roundOf([mocked]), show: { id: 'I-3' }, target: 'http://127.0.0.1:5001/page' }));
    if (model.kind !== 'diagram') throw new Error('expected a diagram');
    expect(model.options.map((entry) => entry.previewUrl)).toEqual(['http://127.0.0.1:5001/mock-a', 'http://other.example/b']);
  });
});
