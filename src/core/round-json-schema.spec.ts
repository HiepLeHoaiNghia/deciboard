import { describe, expect, it } from 'vitest';

import { roundJsonSchema } from './round-json-schema';

type Node = {
  type?: string;
  const?: string;
  properties?: Record<string, Node>;
  required?: string[];
  additionalProperties?: boolean;
  items?: Node;
  oneOf?: Node[];
  enum?: unknown[];
  description?: string;
  minItems?: number;
};

// The generator returns plain JSON of unknown shape; Node names the few keys these tests read.
const schema = roundJsonSchema() as Node;
const item: Node = schema.properties?.items?.items ?? {};
const option: Node = item.properties?.options?.items ?? {};

describe('the JSON Schema of a round', () => {
  it('is a plain JSON object that survives a round trip through JSON text', () => {
    expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
  });

  it('describes an object that allows no key it does not list, and requires what an author must write', () => {
    expect(schema.type).toBe('object');
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(expect.arrayContaining(['id', 'title', 'how', 'noPreference', 'groups', 'items']));
    expect(schema.required).not.toContain('conflicts');
    expect(schema.properties).toHaveProperty('$schema');
  });

  it('requires an item to have the fields the board shows, and at least one option', () => {
    expect(item.required).toEqual(
      expect.arrayContaining(['id', 'group', 'question', 'where', 'options', 'example', 'onScreen'])
    );
    expect(item.required).not.toContain('target');
    expect(item.required).not.toContain('effect');
    expect(item.required).not.toContain('story');
    expect(item.properties?.options?.minItems).toBe(1);
    expect(option.required).toEqual(expect.arrayContaining(['value', 'label']));
  });

  it('has the item tier as 1, 2 or 3', () => {
    expect(item.properties?.tier?.enum).toEqual([1, 2, 3]);
  });

  it('has the preview of an option with a url, a state and an image', () => {
    expect(Object.keys(option.properties?.preview?.properties ?? {}).sort()).toEqual(['image', 'state', 'url']);
  });

  it('has the operations of an option as a choice among objects, one for each operation name', () => {
    const members = option.properties?.ops?.items?.oneOf ?? [];
    const names = members.flatMap((member) => member.properties?.op?.enum ?? [member.properties?.op?.const]);
    expect([...names].sort()).toEqual(
      ['addClass', 'hide', 'insert', 'removeClass', 'reorder', 'replaceWith', 'setAttr', 'setText', 'show'].sort()
    );
    const reorder = members.find((member) => member.properties?.op?.const === 'reorder');
    expect(reorder?.required).toEqual(expect.arrayContaining(['op', 'selector', 'by', 'dir']));
    expect(reorder?.properties?.dir?.enum).toEqual(['asc', 'desc']);
    const insert = members.find((member) => member.properties?.op?.const === 'insert');
    expect(insert?.required).toEqual(expect.arrayContaining(['op', 'selector', 'where', 'html']));
    expect(insert?.properties?.where?.enum).toEqual(['before', 'after', 'prepend', 'append']);
  });

  it('describes the fields an agent has to get right', () => {
    expect(item.properties?.target?.description).toMatch(/selector/i);
    expect(option.properties?.ops?.description).toMatch(/selector/i);
  });
});
