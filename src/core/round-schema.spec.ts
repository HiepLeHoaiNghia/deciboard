import { describe, expect, it } from 'vitest';

import r3 from './fixtures/r3.json';
import { type RoundError, validateRound } from './round-validate';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- test data edited in place by path

const goodRound = (): Json => ({
  id: 'r1',
  title: 'Round 1 · Home page',
  how: 'For each item press Show me, then choose an option.',
  noPreference: 'I have no preference',
  groups: [{ id: 'g1', label: 'Questions', how: 'Each option changes the page at once.' }],
  items: [
    {
      id: 'Q-1',
      group: 'g1',
      question: 'Should the title be short or long?',
      where: 'Home page · header',
      target: '#title',
      options: [
        { value: 'short', label: 'Short', recommended: true },
        { value: 'long', label: 'Long' }
      ],
      example: 'Short: “Work”. Long: “Work: runs, decisions and detours”.',
      onScreen: 'The title of the page changes.',
      effect: 'Q1'
    },
    {
      id: 'Q-2',
      group: 'g1',
      question: 'Show the count badge?',
      where: 'Home page · rail',
      target: '[data-testid=count]',
      options: [
        { value: 'yes', label: 'Yes' },
        { value: 'no', label: 'No' }
      ],
      example: 'The rail shows “2” next to Needs me.',
      onScreen: 'The badge appears or disappears.',
      effect: 'Q2'
    }
  ],
  conflicts: [{ a: ['Q-1', 'long'], b: ['Q-2', 'yes'], say: 'A long title leaves no room for the badge.' }]
});

const errorsOf = (json: unknown): RoundError[] => {
  const result = validateRound(json);
  if (result.ok) {
    throw new Error('the round was accepted, errors were expected');
  }
  return result.errors;
};

/** The one error at `path`; the test fails (and lists the paths it got) when there is none. */
const at = (json: unknown, path: string): RoundError => {
  const errors = errorsOf(json);
  const found = errors.find((error) => error.path === path);
  if (!found) {
    throw new Error(`no error at ${path}; got ${errors.map((error) => error.path).join(', ')}`);
  }
  return found;
};

describe('a good round', () => {
  it('passes and comes back as the same round', () => {
    const json = goodRound();
    const result = validateRound(json);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.round).toEqual(json);
    }
  });

  it('may leave out the conflict rules, a story and the optional fields; conflicts then come back as an empty list', () => {
    const json = goodRound();
    delete json.conflicts;
    const result = validateRound(json);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.round.conflicts).toEqual([]);
    }
  });

  it('may carry a $schema line, for an editor', () => {
    expect(validateRound({ ...goodRound(), $schema: './round.schema.json' }).ok).toBe(true);
  });

  it('accepts round r3 of Acme (17 items), as the parsed JSON and as JSON text', () => {
    expect(r3.items).toHaveLength(17);
    const direct = validateRound(r3);
    expect(direct.ok ? [] : direct.errors).toEqual([]);
    expect(validateRound(JSON.stringify(r3)).ok).toBe(true);
  });
});

describe('the optional fields for later phases', () => {
  const withOps = (ops: unknown[]): Json => {
    const json = goodRound();
    json.items[0].options[0].ops = ops;
    return json;
  };

  it('accepts every operation of tier 1', () => {
    const json = withOps([
      { op: 'hide', selector: '.badge' },
      { op: 'show', selector: '.badge' },
      { op: 'setText', selector: '#title', text: 'Work' },
      { op: 'setAttr', selector: '#title', name: 'data-size', value: 'large' },
      { op: 'addClass', selector: '#title', className: 'is-long' },
      { op: 'removeClass', selector: '#title', className: 'is-short' },
      { op: 'reorder', selector: '.run-list > li', by: 'data-started', dir: 'desc' },
      { op: 'replaceWith', selector: '#title', html: '<h1>Work</h1>' }
    ]);
    expect(validateRound(json).ok).toBe(true);
  });

  it('accepts a preview with a url, a state or an image, and a tier of 1, 2 or 3', () => {
    const json = goodRound();
    json.items[0].tier = 2;
    json.items[0].options[0].preview = { url: '/mockup/index.html?state=short' };
    json.items[0].options[1].preview = { state: 'long', image: 'long.png' };
    expect(validateRound(json).ok).toBe(true);
    for (const tier of [1, 3]) {
      json.items[0].tier = tier;
      expect(validateRound(json).ok).toBe(true);
    }
  });

  it('names an operation that does not exist and lists the ones that do', () => {
    const error = at(withOps([{ op: 'hidden', selector: '.badge' }]), '$.items[0].options[0].ops[0].op');
    expect(error.message).toContain('hidden');
    for (const name of ['hide', 'show', 'setText', 'setAttr', 'addClass', 'removeClass', 'reorder', 'replaceWith']) {
      expect(error.fix).toContain(name);
    }
  });

  it('names the field an operation lacks', () => {
    const error = at(
      withOps([{ op: 'setAttr', selector: '#title', name: 'data-size' }]),
      '$.items[0].options[0].ops[0].value'
    );
    expect(error.message).toContain('value');
    expect(error.fix).toContain('"value"');
  });

  it('refuses an empty selector', () => {
    expect(at(withOps([{ op: 'hide', selector: '' }]), '$.items[0].options[0].ops[0].selector').fix).toContain(
      'selector'
    );
  });

  it('refuses a reorder direction that is not asc or desc, and says which two are allowed', () => {
    const error = at(
      withOps([{ op: 'reorder', selector: 'li', by: 'data-started', dir: 'newest' }]),
      '$.items[0].options[0].ops[0].dir'
    );
    expect(error.fix).toContain('asc');
    expect(error.fix).toContain('desc');
  });

  it('refuses a key an operation does not have (hide takes no text)', () => {
    const error = at(withOps([{ op: 'hide', selector: '.badge', text: 'x' }]), '$.items[0].options[0].ops[0].text');
    expect(error.fix).toContain('Remove');
  });

  it('refuses an empty preview and a preview key that does not exist', () => {
    const json = goodRound();
    json.items[0].options[0].preview = {};
    expect(at(json, '$.items[0].options[0].preview').fix).toMatch(/url.*state.*image/);
    json.items[0].options[0].preview = { link: '/x' };
    expect(at(json, '$.items[0].options[0].preview.link').fix).toContain('Remove');
  });

  it('refuses a tier other than 1, 2 or 3', () => {
    const json = goodRound();
    json.items[0].tier = 4;
    expect(at(json, '$.items[0].tier').fix).toContain('1, 2, 3');
    json.items[0].tier = '2';
    expect(at(json, '$.items[0].tier').fix).toContain('1, 2, 3');
  });

  it('accepts an item state, a query or a path, and refuses a blank one with the fix', () => {
    const json = goodRound();
    json.items[0].state = '?state=thread';
    json.items[1].state = '/ui/work/index.html?state=vacant';
    expect(validateRound(json).ok).toBe(true);
    json.items[0].state = '   ';
    const error = at(json, '$.items[0].state');
    expect(error.fix).toContain('?state=thread');
    json.items[0].state = 3;
    expect(at(json, '$.items[0].state').fix).toContain('?state=thread');
  });
});

describe('a mistake in the round, with the path and what to change', () => {
  it('an option with no label', () => {
    const json = goodRound();
    delete json.items[0].options[1].label;
    const error = at(json, '$.items[0].options[1].label');
    expect(error.message).toContain('Q-1');
    expect(error.message).toContain('label');
    expect(error.fix).toContain('"label"');
  });

  it('an option with an empty label or a value of the wrong type', () => {
    const json = goodRound();
    json.items[0].options[0].label = '';
    expect(at(json, '$.items[0].options[0].label').fix).toContain('label');
    json.items[0].options[0].label = 'Short';
    json.items[0].options[1].value = 7;
    const error = at(json, '$.items[0].options[1].value');
    expect(error.message).toContain('text');
    expect(error.fix).toContain('"value"');
  });

  it('an option value that is the word reserved for no preference', () => {
    const json = goodRound();
    json.items[0].options[1].value = 'none';
    const error = at(json, '$.items[0].options[1].value');
    expect(error.message).toContain('none');
    expect(error.fix).toContain('Rename');
  });

  it('two options of one item with the same value', () => {
    const json = goodRound();
    json.items[0].options[1].value = 'short';
    const error = at(json, '$.items[0].options[1].value');
    expect(error.message).toContain('short');
    expect(error.message).toContain('Q-1');
    expect(error.fix).toContain('Rename');
  });

  it('an item with no options, an empty list or no list at all', () => {
    const json = goodRound();
    json.items[0].options = [];
    expect(at(json, '$.items[0].options').fix).toContain('Add at least one option');
    delete json.items[0].options;
    expect(at(json, '$.items[0].options').fix).toContain('"options"');
  });

  it('an empty example', () => {
    const json = goodRound();
    json.items[1].example = '  ';
    const error = at(json, '$.items[1].example');
    expect(error.message).toContain('Q-2');
    expect(error.fix).toContain('example');
  });

  it('a missing question, where, or on-screen line', () => {
    for (const key of ['question', 'where', 'onScreen']) {
      const json = goodRound();
      delete json.items[0][key];
      expect(at(json, `$.items[0].${key}`).fix).toContain(`"${key}"`);
    }
  });

  it('rejects an architecture item specifying a UI selector target', () => {
    const json = goodRound();
    json.items[0].diagram = 'flow [LR]\nA -> B';
    json.items[0].target = '#login-btn';
    const error = at(json, '$.items[0].target');
    expect(error.message).toContain('Architecture items must not outline web page elements');
    expect(error.fix).toContain('Remove "target"');
  });

  it('rejects a kind "ui" item missing a target', () => {
    const json = goodRound();
    json.items[0].kind = 'ui';
    delete json.items[0].target;
    const error = at(json, '$.items[0].target');
    expect(error.message).toContain('lacks a target CSS selector');
  });

  it('two items with one id, naming the id and the first place it is used', () => {
    const json = goodRound();
    json.items[1].id = 'Q-1';
    const error = at(json, '$.items[1].id');
    expect(error.message).toContain('Q-1');
    expect(error.message).toContain('items[0]');
    expect(error.fix).toContain('Rename');
  });

  it('two groups with one id', () => {
    const json = goodRound();
    json.groups.push({ id: 'g1', label: 'Again', how: 'x' });
    expect(at(json, '$.groups[1].id').message).toContain('g1');
  });

  it('an item in a group that does not exist, listing the groups that do', () => {
    const json = goodRound();
    json.items[1].group = 'nope';
    const error = at(json, '$.items[1].group');
    expect(error.message).toContain('nope');
    expect(error.fix).toContain('g1');
  });

  it('a conflict rule that names an item that does not exist, listing the item ids', () => {
    const json = goodRound();
    json.conflicts[0].a = ['Q-9', 'long'];
    const error = at(json, '$.conflicts[0].a[0]');
    expect(error.message).toContain('Q-9');
    expect(error.fix).toContain('Q-1');
    expect(error.fix).toContain('Q-2');
  });

  it('a conflict rule that names an option value the item does not have, listing the values', () => {
    const json = goodRound();
    json.conflicts[0].b = ['Q-2', 'maybe'];
    const error = at(json, '$.conflicts[0].b[1]');
    expect(error.message).toContain('maybe');
    expect(error.fix).toContain('yes');
    expect(error.fix).toContain('no');
  });

  it('a conflict rule whose two sides are one item (a single answer cannot be both)', () => {
    const json = goodRound();
    json.conflicts[0].b = ['Q-1', 'short'];
    expect(at(json, '$.conflicts[0].b[0]').fix).toContain('different');
  });

  it('a conflict rule with no wording', () => {
    const json = goodRound();
    json.conflicts[0].say = '';
    expect(at(json, '$.conflicts[0].say').fix).toContain('say');
  });

  it('a conflict side that is not a pair of item id and option value', () => {
    const json = goodRound();
    json.conflicts[0].a = ['Q-1'];
    expect(at(json, '$.conflicts[0].a').fix).toContain('[item id, option value]');
  });

  it('a key with a typo, naming the key it was meant to be', () => {
    const json = goodRound();
    json.items[0].options[0].lable = 'Short';
    const error = at(json, '$.items[0].options[0].lable');
    expect(error.message).toContain('lable');
    expect(error.fix).toContain('label');
  });

  it('a key that exists nowhere, listing the keys of that place', () => {
    const json = goodRound();
    json.items[0].colour = 'red';
    const error = at(json, '$.items[0].colour');
    expect(error.fix).toContain('Remove');
    expect(error.fix).toContain('question');
  });

  it('a highlight with no selector', () => {
    const json = goodRound();
    json.items[0].highlight = { label: 'Title' };
    expect(at(json, '$.items[0].highlight.selector').fix).toContain('"selector"');
  });

  it('a round with no items, and a round with no groups', () => {
    const json = goodRound();
    json.items = [];
    expect(at(json, '$.items').fix).toContain('Add at least one item');
    json.groups = [];
    expect(at(json, '$.groups').fix).toContain('Add at least one group');
  });

  it('a field of the wrong kind: a list where text belongs, text where a list belongs', () => {
    const json = goodRound();
    json.title = ['Round'];
    expect(at(json, '$.title').message).toContain('list');
    json.title = 'Round';
    json.items = 'Q-1';
    expect(at(json, '$.items').message).toContain('text');
  });
});

describe('what comes back', () => {
  it('lists every mistake at once, structural and cross-item together, so one run fixes them all', () => {
    const json = goodRound();
    delete json.items[0].options[1].label;
    json.items[1].id = 'Q-1';
    json.conflicts[0].a = ['Q-9', 'long'];
    const paths = errorsOf(json).map((error) => error.path);
    expect(paths).toContain('$.items[0].options[1].label');
    expect(paths).toContain('$.items[1].id');
    expect(paths).toContain('$.conflicts[0].a[0]');
  });

  it('gives every error a path that starts with $, a message and a fix of one sentence', () => {
    const json = goodRound();
    delete json.items[0].options[1].label;
    json.items[0].options[0].lable = 'x';
    json.items[1].group = 'nope';
    json.conflicts[0].b = ['Q-2', 'maybe'];
    for (const error of errorsOf(json)) {
      expect(error.path.startsWith('$')).toBe(true);
      expect(error.message.length).toBeGreaterThan(10);
      expect(error.fix.length).toBeGreaterThan(10);
      expect(error.fix.split('\n')).toHaveLength(1);
    }
  });

  it('never throws, whatever it is given', () => {
    for (const value of [undefined, null, 5, [], {}, 'not json', '{"id":', true]) {
      const errors = errorsOf(value);
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  it('says text that is not JSON is not JSON, with the parser message', () => {
    const error = errorsOf('{"id":')[0];
    expect(error.path).toBe('$');
    expect(error.message).toContain('JSON');
  });

  it('says a round must be an object, and which fields it needs, when given something else', () => {
    const error = errorsOf([])[0];
    expect(error.path).toBe('$');
    expect(error.fix).toContain('"items"');
  });
});
