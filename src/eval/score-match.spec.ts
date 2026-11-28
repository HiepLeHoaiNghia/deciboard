// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { scoreRun } from './score';
import type { AgentEvent } from './types';

const ask: AgentEvent[] = [{ kind: 'command', command: 'npx deciboard ask round.json' }];
/** The answer value is a string no report contains, so a match can only come from the label. */
const matches = (finalText: string, label: string, others: string[]) =>
  scoreRun({
    scenario: { id: 'S2', expectBoard: true },
    transcript: { model: 'm', events: ask, finalText, costUsd: undefined },
    roundFiles: [{ path: 'round.json', valid: true }],
    answers: { decisions: [{ item: 'A-1', answer: 'zzq-value', label, otherLabels: others }] }
  }).reportedMatches;

describe('reporting the chosen option in other words', () => {
  const address = 'Dedicated table customer_default_address(customer_id PK, address_id FK UNIQUE)';
  const others = [
    'Column addresses.is_default with partial unique index (customer_id) WHERE is_default = TRUE',
    'Column customers.default_address_id referencing addresses(id)'
  ];

  it('C18: a report that restates the option with its distinctive words matches, whatever the punctuation of the label', () => {
    expect(matches('Board: http://127.0.0.1:1/ (decided: dedicated `customer_default_address` table). 1. Create it.', address, others)).toBe(true);
  });

  it('C19: a report that keeps the chosen option matches even when it drops the filler words of the label', () => {
    expect(
      matches(
        'Following the board decision to keep the warm brown palette, I will add hover rules.',
        'Keep current warm brown (#6b4f3a)',
        ['Warm amber roast (#c86432), high contrast', 'Deep espresso (#2b1d14), grounded dark roast tone']
      )
    ).toBe(true);
  });

  it('C20: a report that restates another option fails, and one that restates nothing stays ambiguous', () => {
    expect(matches('I will add an is_default column with a partial unique index on addresses.', address, others)).toBe(false);
    expect(matches('Done, starting on the migration now.', address, others)).toBe('ambiguous');
  });
});
