import { type Kind, STARTERS, starterJson } from './starters';

/** The architecture starter: the round the rule files carry, and what `deciboard example` prints by default. */
export const EXAMPLE_ROUND = STARTERS.architecture;

export const exampleJson = (kind: Kind = 'architecture'): string => starterJson(kind);

/** The block `deciboard enable` puts inside the rule files that agents read on every turn. */
export const EXAMPLE_RULE_TEXT = [
  '## Example round (valid; copy its shape, change the content)',
  '',
  'Start from `npx deciboard example <architecture|database|ui>`: it prints a round that the quality checks accept. Edit it for your decision, check it with `npx deciboard validate <round.json> --strict`, then present it with `npx deciboard ask <round.json>`.',
  '',
  'The architecture one:',
  '',
  '```json',
  exampleJson(),
  '```'
].join('\n');
