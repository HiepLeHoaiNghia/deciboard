// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { run } from './run';

const published = join(import.meta.dirname, '../../schema/round.schema.json');

const printed = async (): Promise<string> => {
  const out: string[] = [];
  const result = await run(['schema'], {
    out: (text) => void out.push(text),
    err: () => undefined,
    assets: { boardDir: '', pageScript: null },
    openBrowser: () => undefined
  });
  expect(result.code).toBe(0);
  return out.join('');
};

describe('the published JSON Schema (packages/review-board/schema/round.schema.json)', () => {
  it('is byte for byte the output of `review-board schema`; regenerate it with that command when the round schema changes', async () => {
    expect(readFileSync(published, 'utf8')).toBe(await printed());
  });

  it('is a JSON Schema of a round that names its title and the keys an author must write', () => {
    const schema = JSON.parse(readFileSync(published, 'utf8')) as { title: string; required: string[] };
    expect(schema.title).toBe('Review board round');
    expect(schema.required).toEqual(expect.arrayContaining(['id', 'title', 'groups', 'items']));
  });
});
