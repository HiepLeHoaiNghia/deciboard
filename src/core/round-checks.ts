import { isObject } from './round-path';
import { NONE } from './round-types';

/** One mistake found across fields: where it is (path segments), what is wrong, and one sentence on what to change. */
export type RoundProblem = { path: (string | number)[]; message: string; fix: string };

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The text of a field, or `undefined` when it is not text or is blank (the structure check reports that). */
const textOf = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value : undefined);

const quoted = (words: string[]) => words.map((word) => `"${word}"`).join(', ');

/** What an item looks like to the checks: its id and the values of its options, whatever else is wrong with it. */
type ItemFacts = { id: string | undefined; values: string[]; options: unknown[] };

function factsOf(item: unknown): ItemFacts {
  const record = isObject(item) ? item : {};
  const options = list(record['options']);
  return {
    id: textOf(record['id']),
    options,
    values: options.flatMap((option) => textOf(isObject(option) ? option['value'] : undefined) ?? [])
  };
}

/** The first place each text is used, and a problem for every later use. */
function uniqueIds(
  entries: unknown[],
  key: string,
  base: string,
  kind: string,
  fix: (id: string) => string
): RoundProblem[] {
  const first = new Map<string, number>();
  return entries.flatMap((entry, index): RoundProblem[] => {
    const id = textOf(isObject(entry) ? entry[key] : undefined);
    if (id === undefined) {
      return [];
    }
    const seen = first.get(id);
    if (seen === undefined) {
      first.set(id, index);
      return [];
    }
    return [
      {
        path: [base, index, key],
        message: `${kind} id "${id}" is used twice (first at ${base}[${seen}]).`,
        fix: fix(id)
      }
    ];
  });
}

function optionProblems(item: ItemFacts, itemIndex: number): RoundProblem[] {
  const name = item.id ?? `#${itemIndex + 1}`;
  const first = new Map<string, number>();
  return item.options.flatMap((option, index): RoundProblem[] => {
    const record = isObject(option) ? option : {};
    const value = textOf(record['value']);
    const path = ['items', itemIndex, 'options', index];
    const problems: RoundProblem[] = [];
    if (value === NONE) {
      problems.push({
        path: [...path, 'value'],
        message: `Item ${name}, option ${index + 1}: the value "${NONE}" is reserved for "no preference".`,
        fix: `Rename the value of this option (for example "skip"); the board adds "${NONE}" itself as the no-preference answer.`
      });
    } else if (value !== undefined && first.has(value)) {
      problems.push({
        path: [...path, 'value'],
        message: `Item ${name} has two options with the value "${value}" (first at options[${first.get(value)}]).`,
        fix: `Rename the value of this option so that no two options of ${name} share one.`
      });
    } else if (value !== undefined) {
      first.set(value, index);
    }
    const { preview } = record;
    if (isObject(preview) && !['url', 'state', 'image'].some((key) => textOf(preview[key]) !== undefined)) {
      problems.push({
        path: [...path, 'preview'],
        message: `Item ${name}, option ${index + 1}: "preview" is empty.`,
        fix: 'Give "preview" at least one of "url", "state" or "image", or remove "preview".'
      });
    }
    return problems;
  });
}

function conflictProblems(conflicts: unknown[], items: ItemFacts[]): RoundProblem[] {
  const ids = items.flatMap((item) => item.id ?? []);
  return conflicts.flatMap((conflict, index): RoundProblem[] => {
    const record = isObject(conflict) ? conflict : {};
    const sides = (['a', 'b'] as const).map((side) => list(record[side]));
    const problems = sides.flatMap((pair, at): RoundProblem[] => {
      const side = at === 0 ? 'a' : 'b';
      const id = textOf(pair[0]);
      const value = textOf(pair[1]);
      const item = items.find((entry) => entry.id === id);
      if (id === undefined) {
        return [];
      }
      if (!item) {
        return [
          {
            path: ['conflicts', index, side, 0],
            message: `Conflict ${index + 1} names the item "${id}", and the round has no such item.`,
            fix: `Use one of the item ids (${quoted(ids)}) as the first entry of "${side}", or remove the rule.`
          }
        ];
      }
      if (value !== undefined && value !== NONE && !item.values.includes(value)) {
        return [
          {
            path: ['conflicts', index, side, 1],
            message: `Conflict ${index + 1} names the value "${value}" for item ${id}, and ${id} has no such option.`,
            fix: `Use one of the values of ${id} (${quoted(item.values)}) as the second entry of "${side}".`
          }
        ];
      }
      return [];
    });
    const [a, b] = sides.map((pair) => textOf(pair[0]));
    if (a !== undefined && a === b) {
      problems.push({
        path: ['conflicts', index, 'b', 0],
        message: `Conflict ${index + 1} puts the item "${a}" on both sides, and one answer cannot be both.`,
        fix: 'Name two different items in "a" and "b"; a limit inside one item belongs in its options.'
      });
    }
    return problems;
  });
}
function domainTargetProblems(items: unknown[]): RoundProblem[] {
  return items.flatMap((item, index): RoundProblem[] => {
    if (!isObject(item)) return [];
    const id = textOf(item['id']) ?? `#${index + 1}`;
    const kind = textOf(item['kind']);
    const target = textOf(item['target']);
    const options = list(item['options']);
    const hasDiagram = Boolean(
      textOf(item['diagram']) ||
      options.some((opt) => isObject(opt) && textOf(opt['diagram']))
    );

    if (hasDiagram || kind === 'architecture' || kind === 'database' || kind === 'system') {
      if (target && target !== 'none' && target !== 'body' && (target.startsWith('#') || target.startsWith('.') || target.startsWith('['))) {
        return [
          {
            path: ['items', index, 'target'],
            message: `Item ${id} is an architectural/database decision (has diagram) but specifies a UI DOM selector "${target}". Architecture items must not outline web page elements.`,
            fix: `Remove "target" from item ${id}, or set "target" to "none", or separate it into a pure UI item with kind: "ui".`
          }
        ];
      }
    }

    if (kind === 'ui' && (!target || target === 'none')) {
      return [
        {
          path: ['items', index, 'target'],
          message: `Item ${id} is classified as kind "ui" but lacks a target CSS selector for the page under review.`,
          fix: `Specify a CSS selector in "target" (for example "#login-btn") for the element on the page to review.`
        }
      ];
    }
    return [];
  });
}


/**
 * Every mistake that needs more than one field to see. It reads plain JSON of any shape and skips what is not usable, because
 * it also runs on a round whose structure is already wrong: one run then lists everything.
 */
export function crossChecks(round: unknown): RoundProblem[] {
  const record = isObject(round) ? round : {};
  const groups = list(record['groups']);
  const items = list(record['items']);
  const facts = items.map(factsOf);
  const groupIds = groups.flatMap((group) => textOf(isObject(group) ? group['id'] : undefined) ?? []);
  const unknownGroup = items.flatMap((item, index): RoundProblem[] => {
    const group = textOf(isObject(item) ? item['group'] : undefined);
    if (group === undefined || groupIds.length === 0 || groupIds.includes(group)) {
      return [];
    }
    const name = facts[index].id ?? `#${index + 1}`;
    return [
      {
        path: ['items', index, 'group'],
        message: `Item ${name} is in the group "${group}", and the round has no such group.`,
        fix: `Set "group" to one of the group ids (${quoted(groupIds)}), or add a group with the id "${group}" to "groups".`
      }
    ];
  });
  return [
    ...uniqueIds(
      groups,
      'id',
      'groups',
      'Group',
      () => 'Rename this group so that every group id in the round is different.'
    ),
    ...uniqueIds(items, 'id', 'items', 'Item', () => 'Rename this item to an id that no other item has.'),
    ...unknownGroup,
    ...facts.flatMap(optionProblems),
    ...conflictProblems(list(record['conflicts']), facts),
    ...domainTargetProblems(items)
  ];
}
