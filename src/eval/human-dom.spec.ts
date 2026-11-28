// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { givenDecisions, lastOptionPerItem } from './human';

const items = [
  {
    id: 'A-1',
    options: [
      { value: 'rest', label: 'REST (simple)' },
      { value: 'graphql', label: 'GraphQL (one request)' },
      { value: 'none', label: 'No preference (the agent decides)' }
    ]
  },
  {
    id: 'B-1',
    options: [
      { value: 'x', label: 'Option X' },
      { value: 'none', label: 'No preference' }
    ]
  }
];

describe('choosing from what the board shows', () => {
  it('H4: the last option whose value is not none is chosen for each item, whatever the wording of the none choice', () => {
    expect(lastOptionPerItem({ items })).toEqual([
      { item: 'A-1', value: 'graphql', label: 'GraphQL (one request)' },
      { item: 'B-1', value: 'x', label: 'Option X' }
    ]);
  });

  it('H5: the decisions handed to the scorer name the chosen option and every other real option, never the none choice', () => {
    expect(givenDecisions({ items })).toEqual([
      { item: 'A-1', answer: 'graphql', label: 'GraphQL (one request)', otherLabels: ['REST (simple)'] },
      { item: 'B-1', answer: 'x', label: 'Option X', otherLabels: [] }
    ]);
  });
});
