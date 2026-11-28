// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { validateRound } from '../core/round-validate';
import { USAGE } from './args';
import { AGENTS_RULE, CLAUDE_RULE, CURSOR_MDC, disableRules, enableRules } from './enable';
import { EXAMPLE_ROUND, exampleJson } from './example';
import { run } from './run';

/** The first fenced json block after the "Example round" heading of a rule text. */
const exampleBlockOf = (text: string): string | undefined => {
  const at = text.indexOf('Example round');
  return at < 0 ? undefined : /```json\n([\s\S]*?)\n```/.exec(text.slice(at))?.[1];
};

const make = () => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      out: (text: string) => void out.push(text),
      err: (text: string) => void err.push(text),
      assets: { boardDir: tmpdir(), pageScript: null as string | null },
      openBrowser: () => undefined
    }
  };
};

describe('the starter round', () => {
  it('E1: is a valid round by the product’s own check', () => {
    expect(validateRound(EXAMPLE_ROUND).ok).toBe(true);
  });

  it('E2: the json block inside the CLAUDE and AGENTS rule texts parses and is valid', () => {
    for (const rule of [CLAUDE_RULE, AGENTS_RULE]) {
      const block = exampleBlockOf(rule);
      expect(block, 'a json block after "Example round"').toBeDefined();
      expect(validateRound(JSON.parse(block as string)).ok).toBe(true);
    }
  });

  it('E3: `deciboard example` prints exactly the round and exits 0', async () => {
    const o = make();
    expect(await run(['example'], o.io)).toEqual({ code: 0 });
    expect(o.out.join('')).toBe(`${exampleJson()}\n`);
    expect(o.err).toEqual([]);
    expect(JSON.parse(o.out.join(''))).toEqual(EXAMPLE_ROUND);
  });

  it('E8: `example` with an argument is refused with exit 2 and says how to use it', async () => {
    const o = make();
    expect((await run(['example', 'foo'], o.io)).code).toBe(2);
    expect(o.err.join('')).toContain('Usage: deciboard example');
  });

  it('E9: the topic is none of the evaluation scenarios, so a measurement is not answered by the example', () => {
    const directory = join(import.meta.dirname, '../../eval/scenarios');
    const prompts = readdirSync(directory)
      .filter((name) => name.endsWith('.json'))
      .map((name) => (JSON.parse(readFileSync(join(directory, name), 'utf8')) as { prompt: string }).prompt.toLowerCase());
    const topic = ['logging', 'logger', 'pino', 'winston'];
    for (const prompt of prompts) {
      for (const word of topic) expect(prompt.includes(word), `${word} in a scenario prompt`).toBe(false);
    }
    const shown = exampleJson().toLowerCase();
    for (const word of ['order', 'address', 'button', 'colour', 'color', 'graphql', 'rest ', 'function name']) {
      expect(shown.includes(word), `${word} in the example`).toBe(false);
    }
  });

  it('E10: the usage text lists the command', () => {
    expect(USAGE).toContain('deciboard example');
  });
});

describe('enable and disable with the starter round', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-example-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('E4: the block written to CLAUDE.md and AGENTS.md is the output of `example`', () => {
    enableRules({ targetDir: dir });
    for (const file of ['CLAUDE.md', 'AGENTS.md']) {
      expect(exampleBlockOf(readFileSync(join(dir, file), 'utf8')), file).toBe(exampleJson());
    }
  });

  it('E6: enabling twice leaves one starter round per file', () => {
    enableRules({ targetDir: dir });
    enableRules({ targetDir: dir });
    for (const file of ['CLAUDE.md', 'AGENTS.md']) {
      const text = readFileSync(join(dir, file), 'utf8');
      expect(text.split('Example round').length - 1, file).toBe(1);
    }
  });

  it('E7: disabling leaves no starter round behind', () => {
    enableRules({ targetDir: dir });
    disableRules({ targetDir: dir });
    for (const file of ['CLAUDE.md', 'AGENTS.md']) {
      let text = '';
      try {
        text = readFileSync(join(dir, file), 'utf8');
      } catch {
        // the file was only ours, so it is gone
      }
      expect(text.includes('Example round'), file).toBe(false);
    }
  });

  it('E11: the Cursor rule points to the command and does not repeat the round', () => {
    expect(CURSOR_MDC).toContain('npx deciboard example');
    expect(CURSOR_MDC).not.toContain('"options"');
  });
});
