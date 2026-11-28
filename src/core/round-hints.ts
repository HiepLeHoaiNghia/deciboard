/** How a value is named in a message. */
export const kindOf = (value: unknown): string => {
  if (value === undefined) {
    return 'missing';
  }
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'a list';
  }
  const kinds: Record<string, string> = {
    string: 'text',
    number: 'a number',
    boolean: 'true or false',
    object: 'an object'
  };
  return kinds[typeof value] ?? typeof value;
};

/** The zod type names, as the author reads them. */
export const EXPECTED: Record<string, string> = {
  string: 'text',
  number: 'a number',
  boolean: 'true or false',
  array: 'a list',
  object: 'an object',
  tuple: 'a list'
};

/** What the author writes for a key that is missing or empty. */
export const HINT: Record<string, string> = {
  id: 'a short id, unique in the round (for example "Q-1")',
  title: 'the title of the round',
  how: 'the how-to line the person reads',
  noPreference: 'the wording of the no-preference answer (for example "I have no preference")',
  groups: 'a list of groups, each {"id", "label", "how"}',
  items: 'a list of items to decide',
  group: 'the id of one of the groups',
  label: 'the words the person reads for this option',
  value: 'a short word, unique inside the item (for example "yes")',
  question: 'what is asked',
  where: 'which state or screen of the page the item is on, in words',
  target: 'a CSS selector of the place on the page that Show me outlines',
  options: 'a list with at least one option, each {"value", "label"}',
  example: 'one concrete example of what the options change',
  onScreen: 'what changes on the screen when an option is chosen',
  effect: 'a short key the page reads (for example "Q1")',
  selector: 'a CSS selector of the elements to change',
  state:
    'an address relative to the target, for example "?state=thread" or "/ui/work/other.html?x=1" (leave "state" out when the item is on whatever the page shows)',
  say: 'why the two answers cannot both stand',
  color: 'a CSS colour as #rgb, #rrggbb, an rgb function or an hsl function, with 4.5:1 or more against white'
};

/** What to do about a list with too few entries. */
export const LISTS: Record<string, string> = {
  options: 'Add at least one option to "options", for example {"value": "yes", "label": "Yes"}.',
  items: 'Add at least one item to "items".',
  groups:
    'Add at least one group to "groups", for example {"id": "g1", "label": "Questions", "how": "Each option changes the page."}.'
};
