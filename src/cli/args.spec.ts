import { describe, expect, it } from 'vitest';

import { type Parsed, parseArgs, USAGE } from './args';

describe('review-board open', () => {
  it('takes the round file, --target, and defaults the port and inject mode', () => {
    expect(parseArgs(['open', 'r3.json', '--target', 'http://localhost:6006/x'])).toEqual({
      kind: 'open',
      round: 'r3.json',
      target: 'http://localhost:6006/x',
      port: 4747,
      inject: true,
      open: false,
      watch: false,
      wait: false,
      reuse: false,
      fresh: false
    });
  });

  it('reads --port, --no-inject and --open, in any order', () => {
    expect(
      parseArgs(['open', '--port', '5000', '--open', 'r.json', '--no-inject', '--target', 'http://a.test/'])
    ).toEqual({
      kind: 'open',
      round: 'r.json',
      target: 'http://a.test/',
      port: 5000,
      inject: false,
      open: true,
      watch: false,
      wait: false,
      reuse: false,
      fresh: false
    });
    expect(parseArgs(['open', 'r.json', '--target=http://a.test/', '--port=0'])).toMatchObject({
      kind: 'open',
      port: 0
    });
  });

  it('reads --watch, in any order, and it is off without it', () => {
    expect(parseArgs(['open', '--watch', 'r.json', '--target', 'http://a.test/'])).toMatchObject({
      kind: 'open',
      watch: true
    });
    expect(parseArgs(['open', 'r.json', '--target', 'http://a.test/', '--no-inject', '--watch'])).toMatchObject({
      inject: false,
      watch: true
    });
    expect(parseArgs(['open', 'r.json', '--target', 'http://a.test/'])).toMatchObject({ watch: false });
  });

  it('reads --wait, in any order, and it is off without it', () => {
    expect(parseArgs(['open', '--wait', 'r.json'])).toMatchObject({ kind: 'open', round: 'r.json', wait: true });
    expect(parseArgs(['open', 'r.json', '--open', '--wait'])).toMatchObject({ open: true, wait: true });
    expect(parseArgs(['open', 'r.json'])).toMatchObject({ wait: false });
  });

  it('names --watch in the usage of open and of the command', () => {
    expect(USAGE).toContain('--watch');
    const refused = parseArgs(['open', 'r.json', '--target', 'http://a.test/', '--bogus']);
    expect(refused.kind === 'error' && refused.message).toContain('--watch');
  });

  it('allows opening without --target for standalone full-canvas mode', () => {
    expect(parseArgs(['open', 'r.json'])).toEqual({
      kind: 'open',
      round: 'r.json',
      target: undefined,
      port: 4747,
      inject: true,
      open: false,
      watch: false,
      wait: false,
      reuse: false,
      fresh: false
    });
  });

  it.each([
    [['open', '--target', 'http://a.test/'], 'round file'],
    [['open', 'r.json', '--target', 'not a url'], 'not a URL'],
    [['open', 'r.json', '--target', 'ftp://a.test/'], 'http'],
    [['open', 'r.json', '--target', 'http://a.test/', '--port', 'abc'], '--port'],
    [['open', 'r.json', '--target', 'http://a.test/', '--port', '70000'], '--port'],
    [['open', 'r.json', 'extra', '--target', 'http://a.test/'], 'extra'],
    [['open', 'r.json', '--target', 'http://a.test/', '--bogus'], '--bogus']
  ])('refuses %j and says what to change (%s)', (argv, word) => {
    const parsed = parseArgs(argv);
    expect(parsed.kind).toBe('error');
    expect(parsed.kind === 'error' && parsed.message).toContain(word);
    expect(parsed.kind === 'error' && parsed.message).toContain('deciboard open <round.json> [--target <url>]');
  });
});

describe('the other commands', () => {
  it('validate takes one round file', () => {
    expect(parseArgs(['validate', 'r3.json'])).toEqual({ kind: 'validate', round: 'r3.json', strict: false, listRules: false });
    expect(parseArgs(['validate']).kind).toBe('error');
  });

  it('schema takes nothing', () => {
    expect(parseArgs(['schema'])).toEqual({ kind: 'schema' });
    expect(parseArgs(['schema', 'x']).kind).toBe('error');
  });

  it('help, --help and no argument print the usage', () => {
    for (const argv of [[], ['help'], ['--help'], ['-h']]) {
      expect(parseArgs(argv)).toEqual({ kind: 'help' });
    }
    expect(USAGE).toContain('deciboard open');
    expect(USAGE).toContain('deciboard validate');
    expect(USAGE).toContain('deciboard schema');
    expect(USAGE).toContain('deciboard enable');
  });

  it('an unknown command is an error that lists the commands', () => {
    const parsed = parseArgs(['serve']);
    expect(parsed.kind === 'error' && parsed.message).toContain('serve');
    for (const command of ['open', 'ask', 'validate', 'schema', 'example', 'enable', 'disable']) {
      expect(parsed.kind === 'error' && parsed.message).toContain(command);
    }
  });
});

describe('deciboard ask', () => {
  const ask = (...args: string[]) => parseArgs(['ask', ...args]);
  const HOURS_8 = 8 * 60 * 60 * 1000;

  /** The refusal text of `parsed`; fails unless it is an error that is about ask, not the "Unknown command" of a command that does not exist yet. */
  const refusal = (parsed: Parsed): string => {
    expect(parsed.kind).toBe('error');
    const text = parsed.kind === 'error' ? parsed.message : '';
    expect(text).not.toContain('Unknown command');
    return text;
  };

  it('A1: takes the round file and defaults to a browser, injection, an 8 hour limit and no reuse or fresh', () => {
    expect(ask('r.json')).toEqual({
      kind: 'ask',
      round: 'r.json',
      target: undefined,
      inject: true,
      open: true,
      timeoutMs: HOURS_8,
      reuse: false,
      fresh: false
    });
  });

  it('A2: reads --target, --no-inject, --no-open, --reuse in any order', () => {
    expect(ask('--no-open', 'r.json', '--target', 'http://a.test/x', '--no-inject')).toMatchObject({
      kind: 'ask',
      round: 'r.json',
      target: 'http://a.test/x',
      inject: false,
      open: false
    });
    expect(ask('r.json', '--reuse')).toMatchObject({ kind: 'ask', reuse: true, fresh: false });
    expect(ask('r.json', '--fresh')).toMatchObject({ kind: 'ask', reuse: false, fresh: true });
    expect(ask('r.json', '--target=http://a.test/')).toMatchObject({ kind: 'ask', target: 'http://a.test/' });
  });

  it.each([
    ['30s', 30_000],
    ['5m', 300_000],
    ['2h', 7_200_000],
    ['0', 0]
  ])('A3: --timeout %s means %i ms (0 is no limit)', (value, ms) => {
    expect(ask('r.json', '--timeout', value)).toMatchObject({ kind: 'ask', timeoutMs: ms });
    expect(ask('r.json', `--timeout=${value}`)).toMatchObject({ kind: 'ask', timeoutMs: ms });
  });

  it.each(['abc', '-5', '1.5m', '5', '', '0s', '1d'])('A4: refuses --timeout "%s" and gives an example', (value) => {
    const text = refusal(ask('r.json', '--timeout', value));
    expect(text).toContain('--timeout');
    expect(text).toContain('30s');
  });

  it('A5: refuses --reuse together with --fresh', () => {
    const text = refusal(ask('r.json', '--reuse', '--fresh'));
    expect(text).toContain('--reuse');
    expect(text).toContain('--fresh');
    expect(text).toContain('together');
  });

  it.each(['file:///etc/passwd', 'javascript:alert(1)', 'ftp://a.test/', 'not a url'])(
    'A6: refuses --target %s and says only http or https is allowed',
    (target) => {
      const text = refusal(ask('r.json', '--target', target));
      expect(text).toContain('--target');
      expect(text).toMatch(/http/);
    }
  );

  it('A7: refuses --port and says ask always picks a free port', () => {
    const text = refusal(ask('r.json', '--port', '5000'));
    expect(text).toContain('--port');
    expect(text).toContain('free port');
  });

  it.each([
    [[], 'round file'],
    [['a.json', 'b.json'], 'b.json'],
    [['r.json', '--bogus'], '--bogus']
  ])('A8: refuses %j and says what to change (%s)', (argv, word) => {
    const text = refusal(ask(...argv));
    expect(text).toContain(word);
    expect(text).toContain('deciboard ask <round.json>');
  });

  it('A9: the usage names ask, its options and its exit codes', () => {
    expect(USAGE).toContain('deciboard ask');
    for (const word of ['--timeout', '--reuse', '--fresh', '--no-open', 'Exit codes']) {
      expect(USAGE).toContain(word);
    }
  });
});
