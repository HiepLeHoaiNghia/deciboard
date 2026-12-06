import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DEMO_PRESETS } from '../demo/demo-rounds';

import { answerItem, problemsOf } from './core/answers';
import { lintRound } from './core/round-lint';
import { validateRound } from './core/round-validate';

const targetHtml = readFileSync(join(import.meta.dirname, '..', 'demo/public/target-app.html'), 'utf8');

describe('static demo rounds', () => {
  for (const [id, preset] of Object.entries(DEMO_PRESETS)) {
    it(`preset "${id}" passes schema validation and strict quality lint`, () => {
      const checked = validateRound(preset.round);
      expect(checked.ok, checked.ok ? '' : JSON.stringify(checked.errors, null, 2)).toBe(true);
      if (checked.ok) {
        expect(lintRound(checked.round)).toEqual([]);
      }
    });
  }

  it('every UI target and op selector exists in demo/public/target-app.html', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(targetHtml, 'text/html');
    for (const item of DEMO_PRESETS.full.round.items) {
      if (item.kind !== 'ui') {
        continue;
      }
      expect(item.target, `${item.id} target`).toBeTruthy();
      expect(doc.querySelector(item.target!), `${item.id} target ${item.target}`).not.toBeNull();
      for (const option of item.options) {
        for (const op of option.ops ?? []) {
          expect(doc.querySelector(op.selector), `${item.id}/${option.value} selector ${op.selector}`).not.toBeNull();
        }
      }
    }
  });

  it('Conflict Guard flags incompatible JWT + instant session delete answers', () => {
    const now = '2026-12-06T00:00:00Z';
    let answers = answerItem({}, 'ARCH-1', 'jwt', now);
    answers = answerItem(answers, 'ARCH-2', 'instant-delete', now);
    const problems = problemsOf(DEMO_PRESETS.full.round, answers);
    expect(problems.some((p) => p.kind === 'conflict' && p.items.includes('ARCH-1') && p.items.includes('ARCH-2'))).toBe(true);
  });
});
