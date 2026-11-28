import type { Item, Option, Round } from './round-types';

export const option = (value: string, label = value.toUpperCase(), extra: Partial<Option> = {}): Option => ({ value, label, ...extra });

/** A valid item with two options; `extra` changes what a test needs. */
export const item = (id: string, extra: Partial<Item> = {}): Item => ({
  id,
  group: 'g',
  question: `Question ${id}?`,
  where: 'In the backend',
  example: 'For example, one or the other.',
  onScreen: 'Nothing on the screen changes.',
  options: [option('a'), option('b')],
  ...extra
});

/** A valid round of the given items (one item `I-1` when none are given). */
export const roundOf = (items: Item[] = [item('I-1')]): Round => ({
  id: 'lint-fixture',
  title: 'Lint fixture',
  how: 'Choose one option for each question.',
  noPreference: 'No preference',
  groups: [{ id: 'g', label: 'Group', how: 'Choose.' }],
  conflicts: [],
  items
});
