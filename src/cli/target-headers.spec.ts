// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseArgs } from './args';
import { targetHeadersFromFlags, targetHeadersOf } from './target-headers';

describe('the headers given for the page under review', () => {
  it('T1: names are lower-cased, a cookie given twice is joined, and a later header of the same name wins', () => {
    expect(targetHeadersOf([['Authorization', 'Bearer a'], ['cookie', 'a=1'], ['Cookie', 'b=2'], ['x-env', 'one'], ['X-Env', 'two']])).toEqual({
      headers: { authorization: 'Bearer a', cookie: 'a=1; b=2', 'x-env': 'two' }
    });
  });

  it('T2: a name that is not a header name, a header deciboard owns, an empty value and a line break are refused, and the problem never holds the value', () => {
    const secret = 'tok-9f3a-secret';
    for (const pairs of [[['bad name', secret]], [['Host', secret]], [['accept-encoding', secret]], [['x-a', '']], [['x-a', `${secret}\r\nx-b: 1`]]] as Array<Array<[string, string]>>) {
      const result = targetHeadersOf(pairs);
      expect('problem' in result).toBe(true);
      expect(JSON.stringify(result)).not.toContain(secret);
    }
  });

  it('T3: flags need a target and the proxy, and a header needs "Name: value"', () => {
    const on = { target: true, inject: true };
    expect(targetHeadersFromFlags([], [], { target: false, inject: false })).toEqual({ headers: undefined });
    expect(targetHeadersFromFlags(['A: b'], [], { ...on, target: false })).toHaveProperty('problem');
    expect(targetHeadersFromFlags([], ['sid=1'], { ...on, inject: false })).toHaveProperty('problem');
    expect(targetHeadersFromFlags(['no colon here'], [], on)).toHaveProperty('problem');
    expect(targetHeadersFromFlags(['Authorization: Bearer x'], ['sid=1'], on)).toEqual({
      headers: { authorization: 'Bearer x', cookie: 'sid=1' }
    });
  });

  it('T4: ask and open parse --header and --cookie (also as --header=...), and refuse them without a target or with --no-inject', () => {
    const asked = parseArgs(['ask', 'r.json', '--target', 'http://localhost:3000', '--header', 'Authorization: Bearer x', '--cookie=sid=1']);
    expect(asked).toMatchObject({ kind: 'ask', targetHeaders: { authorization: 'Bearer x', cookie: 'sid=1' } });
    const opened = parseArgs(['open', 'r.json', '--target', 'http://localhost:3000', '--cookie', 'sid=1']);
    expect(opened).toMatchObject({ kind: 'open', targetHeaders: { cookie: 'sid=1' } });
    expect(parseArgs(['ask', 'r.json', '--cookie', 'sid=1']).kind).toBe('error');
    expect(parseArgs(['ask', 'r.json', '--target', 'http://localhost:3000', '--cookie', 'sid=1', '--no-inject']).kind).toBe('error');
    expect(parseArgs(['ask', 'r.json', '--target', 'http://localhost:3000'])).not.toHaveProperty('targetHeaders');
  });
});
