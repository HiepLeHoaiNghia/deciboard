// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { compareDiagrams, markersFor } from './compare';

const jwt = ['flow [LR]', 'Client -> Gateway: Bearer JWT', 'Gateway -> *Auth: Verify', 'Gateway -> Core: Forward Request'].join('\n');
const session = [
  'flow [LR]',
  'Client -> Gateway: Cookie SID',
  'Gateway -> Auth: Session ID',
  'Auth -> [(RedisCache)]: Query',
  'Gateway -> Core: Forward Request'
].join('\n');

const ok = (a: string, b: string) => {
  const result = compareDiagrams(a, b);
  if (!result.ok) throw new Error(result.error);
  return result;
};

describe('compareDiagrams', () => {
  it('K1: two diagrams that are the same have no difference', () => {
    const result = ok(jwt, jwt);
    expect(result.nodes).toEqual({});
    expect(result.edges).toEqual({});
    expect(result.counts).toEqual({ added: 0, removed: 0, changed: 0 });
  });

  it('K2: a node only in B is added, a node only in A is removed, and so are their edges', () => {
    const forward = ok(jwt, session);
    expect(forward.nodes).toEqual({ RedisCache: 'added' });
    expect(forward.edges['Auth->RedisCache']).toBe('added');
    const back = ok(session, jwt);
    expect(back.nodes).toEqual({ RedisCache: 'removed' });
    expect(back.edges['Auth->RedisCache']).toBe('removed');
  });

  it('K3: a node with the same id and another label, sublabel, type tag or shape is changed', () => {
    const base = 'flow [LR]\nA -> B';
    expect(ok(base, 'flow [LR]\nA -> [(B)]').nodes).toEqual({ B: 'changed' });
    expect(ok('flow [LR]\nA -> B', 'flow [LR]\nA -> B').nodes).toEqual({});
  });

  it('K4: an edge that gains, loses or changes its label is added, removed or changed', () => {
    const result = ok(jwt, session);
    expect(result.edges['Client->Gateway']).toBe('changed');
    expect(result.edges['Gateway->Auth']).toBe('changed');
    expect(result.edges['Gateway->Core']).toBeUndefined();
    expect(result.counts).toEqual({ added: 2, removed: 0, changed: 2 });
  });

  it('K8: an edge that turns accent (-> becomes =>) is changed, and the same accent edge on both sides is not', () => {
    const plain = 'flow [LR]\nA -> B: go';
    const accent = 'flow [LR]\nA => B: go';
    expect(ok(plain, accent).edges['A->B']).toBe('changed');
    expect(ok(accent, accent).edges).toEqual({});
  });

  it('K5: the order of the lines does not matter', () => {
    const shuffled = ['flow [LR]', 'Gateway -> Core: Forward Request', 'Gateway -> *Auth: Verify', 'Client -> Gateway: Bearer JWT'].join('\n');
    const result = ok(jwt, shuffled);
    expect(result.nodes).toEqual({});
    expect(result.edges).toEqual({});
  });

  it('K6: markersFor gives each side what it should show: A the removed and changed, B the added and changed', () => {
    const result = ok(jwt, session);
    expect(markersFor(result, 'a').nodes).toEqual({});
    expect(markersFor(result, 'b').nodes).toEqual({ RedisCache: 'added' });
    expect(Object.keys(markersFor(result, 'a').edges).sort()).toEqual(['Client->Gateway', 'Gateway->Auth']);
    expect(markersFor(ok(session, jwt), 'a').nodes).toEqual({ RedisCache: 'removed' });
    expect(markersFor(ok(session, jwt), 'b').nodes).toEqual({});
  });

  it('K7: a diagram that does not parse gives an error that names the side', () => {
    const left = compareDiagrams('flow [LR]\n# no nodes here', jwt);
    expect(left.ok).toBe(false);
    expect(!left.ok && left.side).toBe('a');
    const right = compareDiagrams(jwt, '');
    expect(right.ok).toBe(false);
    expect(!right.ok && right.side).toBe('b');
  });
});
