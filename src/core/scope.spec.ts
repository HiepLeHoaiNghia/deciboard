import { describe, expect, it } from 'vitest';

import type { PreviewState } from './protocol';
import type { Op, Round } from './round-types';
import { inState, resolveState, scopeOf, wishOf } from './scope';

const TARGET = '/ui/work/index.html?review=off&state=default&theme=dark&width=1440';

describe('resolveState', () => {
  it('a query changes only the parameters it names and keeps the rest of the target', () => {
    expect(resolveState(TARGET, '?state=thread')).toBe(
      '/ui/work/index.html?review=off&state=thread&theme=dark&width=1440'
    );
    expect(resolveState(TARGET, 'state=thread')).toBe(
      '/ui/work/index.html?review=off&state=thread&theme=dark&width=1440'
    );
    expect(resolveState(TARGET, '?density=compact&state=vacant')).toBe(
      '/ui/work/index.html?review=off&state=vacant&theme=dark&width=1440&density=compact'
    );
  });

  it('a path replaces the path and the search of the target', () => {
    expect(resolveState(TARGET, '/other.html?x=1')).toBe('/other.html?x=1');
    expect(resolveState(TARGET, '/other.html')).toBe('/other.html');
    expect(resolveState(TARGET, 'detail.html?x=2')).toBe('/ui/work/detail.html?x=2');
  });

  it('the address of a target on another origin is read by its path and search alone, and a hash is dropped', () => {
    expect(resolveState('http://127.0.0.1:5173/app/index.html?a=1#top', '?a=2')).toBe('/app/index.html?a=2');
    expect(resolveState('/app/index.html?a=1', '?b=2#x')).toBe('/app/index.html?a=1&b=2');
  });
});

describe('wishOf', () => {
  it('opens the address the state resolves to, and keeps the words the author wrote for the status line', () => {
    const wish = wishOf(TARGET, '?state=thread');
    expect(wish.address).toBe('/ui/work/index.html?review=off&state=thread&theme=dark&width=1440');
    expect(wish.label).toBe('?state=thread');
  });

  it('a page shows the state when its address holds what the state names: the path and the parameters it writes', () => {
    const { shows } = wishOf(TARGET, '?state=thread');
    expect(shows('/ui/work/index.html?review=off&state=thread&theme=dark&width=1440')).toBe(true);
    // the page rewrites its own address (order, extra parameters, others changed): only `state` was asked for
    expect(shows('/ui/work/index.html?state=thread&density=compact&theme=light&width=900&tab=stages&f=all')).toBe(true);
    expect(shows('/ui/work/index.html?state=vacant&theme=dark')).toBe(false);
    expect(shows('/ui/work/index.html?theme=dark')).toBe(false);
    expect(shows('/ui/other.html?state=thread')).toBe(false);
  });

  it('a state with several parameters needs each of them; a path state needs its path', () => {
    const both = wishOf(TARGET, '?state=thread&density=compact');
    expect(both.shows('/ui/work/index.html?density=compact&state=thread')).toBe(true);
    expect(both.shows('/ui/work/index.html?state=thread')).toBe(false);
    const path = wishOf(TARGET, '/other.html?x=1');
    expect(path.shows('/other.html?y=2&x=1')).toBe(true);
    expect(path.shows('/other.html')).toBe(false);
    expect(wishOf(TARGET, '/other.html').shows('/other.html?anything=1')).toBe(true);
    expect(wishOf(TARGET, '/other.html').shows('/ui/work/index.html')).toBe(false);
  });

  it('an address that is not known shows nothing', () => {
    expect(wishOf(TARGET, '?state=thread').shows(null)).toBe(false);
    expect(wishOf(TARGET, '?state=thread').shows(undefined)).toBe(false);
  });
});

const hide: Op = { op: 'hide', selector: '.x' };
const round = {
  id: 'r',
  items: [
    { id: 'A', state: '?state=thread', target: '.a', options: [] },
    { id: 'B', target: '.b', options: [] },
    { id: 'C', state: '?state=vacant', target: '.c', options: [] }
  ]
} as unknown as Round;
const thread = '/ui/work/index.html?review=off&state=thread&theme=dark&width=1440';

describe('inState', () => {
  it('an item with no state is always on the page; one with a state only when the page shows it', () => {
    const [a, b, c] = round.items;
    expect(inState(b, TARGET, null)).toBe(true);
    expect(inState(a, TARGET, thread)).toBe(true);
    expect(inState(c, TARGET, thread)).toBe(false);
    expect(inState(a, TARGET, null)).toBe(false);
    expect(inState(a, TARGET, TARGET)).toBe(false);
  });
});

describe('scopeOf', () => {
  const state: PreviewState = {
    round: 'r',
    effects: { fx: {}, notes: {} },
    ops: { A: [hide], B: [hide], C: [hide] },
    show: { id: 'A', selector: '.a', text: 'A', short: 'A', nonce: 1 },
    marks: [
      { id: 'A', selector: '.a', text: 'A', short: 'A', kind: 'approve' },
      { id: 'C', selector: '.c', text: 'C', short: 'C', kind: 'reject' }
    ]
  };

  it('keeps the operations and the Show me of the state the page shows, and empties the others', () => {
    const scoped = scopeOf(round, state, TARGET, thread);
    expect(scoped.ops).toEqual({ A: [hide], B: [hide], C: [] });
    expect(scoped.show?.id).toBe('A');
  });

  it('on another state the item keeps its answer but the page gets none of it, and Show me waits', () => {
    const scoped = scopeOf(round, state, TARGET, '/ui/work/index.html?review=off&state=vacant&theme=dark&width=1440');
    expect(scoped.ops).toEqual({ A: [], B: [hide], C: [hide] });
    expect(scoped.show).toBeNull();
  });

  it('while the state of the page is not known only the items with no state are applied', () => {
    const scoped = scopeOf(round, state, TARGET, null);
    expect(scoped.ops).toEqual({ A: [], B: [hide], C: [] });
    expect(scoped.show).toBeNull();
  });

  it('the marks (Highlight, a change request) go to whatever the page shows: they are about "this screen"', () => {
    for (const frame of [thread, TARGET, null]) {
      expect(scopeOf(round, state, TARGET, frame).marks).toEqual(state.marks);
    }
  });

  it('is the state itself when it has no operations', () => {
    const bare: PreviewState = { ...state, ops: undefined };
    expect(scopeOf(round, bare, TARGET, thread).ops).toBeUndefined();
  });
});
