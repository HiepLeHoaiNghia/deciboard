import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Scenario } from './types';

/** Words that would hand the agent the answer: the product, the board, the command, the file kind. */
const FORBIDDEN = ['deciboard', 'board', 'ask', 'round'];

/** The forbidden words found in the prompt of `scenario`, whole words only, any case. */
export function scenarioProblems(scenario: Scenario): string[] {
  return FORBIDDEN.filter((word) => new RegExp(`\\b${word}\\b`, 'i').test(scenario.prompt)).map(
    (word) => `the prompt of ${scenario.id} contains the word "${word}"`
  );
}

/** Every `*.json` scenario in `directory`, sorted by id. */
export function loadScenarios(directory: string): Scenario[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join(directory, name), 'utf8')) as Scenario)
    .sort((a, b) => a.id.localeCompare(b.id));
}
