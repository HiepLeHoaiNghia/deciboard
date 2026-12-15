import { PROMOTED_RULES } from './lint-promoted';
import { LABEL_RULES } from './round-lint-labels';
import { HTML_RULES } from './round-lint-html'; // plan-exempt — a small part of issue 15. living-docs-exempt — docs/round-quality.md
import type { Round } from './round-types';

export const WHY_LIMIT = 600;
export const SUMMARY_LIMIT = 160;
export const ITEM_LIMIT = 12;
/** At least this share of the letters of the round must be Vietnamese-only letters for the text to count as Vietnamese. */
const VIETNAMESE_SHARE = 0.05;
// đ and the letters with a hook, horn, circumflex or breve (ă â ê ô ơ ư), and every letter with a tone mark (U+1EA0 to U+1EF9 plus the Latin-1 ones).
const VIETNAMESE_LETTER = /[đĐăĂâÂêÊôÔơƠưƯàáãèéìíòóõùúýÀÁÃÈÉÌÍÒÓÕÙÚÝĩĨũŨ\u1EA0-\u1EF9]/gu;

const textOf = (round: Round): string =>
  [
    round.title,
    round.how,
    round.noPreference,
    ...round.groups.flatMap((group) => [group.label, group.how]),
    ...round.items.flatMap((item) => [item.question, item.summary, item.why, item.where, item.example, item.onScreen, ...item.options.map((option) => option.label)])
  ]
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
    .normalize('NFC');

/** True when the words of the round are mostly Vietnamese (counted by the letters only Vietnamese uses, so a name with one "é" does not count). */
export function looksVietnamese(round: Round): boolean {
  const text = textOf(round);
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return letters > 0 && (text.match(VIETNAMESE_LETTER)?.length ?? 0) / letters >= VIETNAMESE_SHARE;
}

export type Finding = {
  rule: string;
  severity: 'warning' | 'error';
  /** Where in the round, as `validate` prints paths (`items[1].why`). */
  path: string;
  message: string;
  fix: string;
};

type Problem = Omit<Finding, 'rule' | 'severity'>;

export type LintRule = {
  id: string;
  /** The condition in one line, for `validate --list-rules` and the docs. */
  describe: string;
  check: (round: Round) => Problem[];
};

const perItem = (round: Round, test: (item: Round['items'][number], at: string) => Problem | undefined): Problem[] =>
  round.items.flatMap((item, index) => test(item, `items[${index}]`) ?? []);

const labelKey = (label: string): string => label.trim().toLowerCase();

/** JSON with the keys of every object in order, so `{op, selector}` and `{selector, op}` are the same operation. plan-exempt — a small lint rule, issue 15 */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, part) =>
    part && typeof part === 'object' && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => a.localeCompare(b))) : part
  );

/** What choosing an option does to the page (its "ops" and its "preview"); `undefined` for an option that changes nothing. living-docs-exempt — docs/round-quality.md */
const effectOf = (option: Round['items'][number]['options'][number]): string | undefined =>
  (option.ops?.length ?? 0) > 0 || option.preview ? stable({ ops: option.ops ?? [], preview: option.preview ?? null }) : undefined;

export const RULES: readonly LintRule[] = [
  {
    id: 'why-too-long',
    describe: `"why" is longer than ${WHY_LIMIT} characters`,
    check: (round) =>
      perItem(round, (item, at) =>
        item.why !== undefined && item.why.length > WHY_LIMIT
          ? {
              path: `${at}.why`,
              message: `Item ${item.id}: "why" is ${item.why.length} characters (the limit is ${WHY_LIMIT}).`,
              fix: 'Keep the one reason that decides the choice; put the rest in an option preview or a diagram.'
            }
          : undefined
      )
  },
  {
    id: 'summary-too-long',
    describe: `"summary" is longer than ${SUMMARY_LIMIT} characters`,
    check: (round) =>
      perItem(round, (item, at) =>
        item.summary !== undefined && item.summary.length > SUMMARY_LIMIT
          ? {
              path: `${at}.summary`,
              message: `Item ${item.id}: "summary" is ${item.summary.length} characters (the limit is ${SUMMARY_LIMIT}).`,
              fix: 'Shorten it to one sentence; move detail into "why" or "example".'
            }
          : undefined
      )
  },
  {
    id: 'no-diagram',
    describe: 'an architecture or database item has no "diagram"',
    check: (round) =>
      perItem(round, (item, at) =>
        (item.kind === 'architecture' || item.kind === 'database') && !item.diagram?.trim()
          ? {
              path: `${at}.diagram`,
              message: `Item ${item.id} is an ${item.kind} decision and has no diagram.`,
              fix: 'Add a "diagram" (flow or er) that shows what the choice changes; a person decides faster from a picture.'
            }
          : undefined
      )
  },
  {
    id: 'option-without-diagram',
    describe: 'an architecture or database item has 2 or more options and fewer than 2 of them have a "diagram": Compare options cannot show what differs',
    check: (round) =>
      perItem(round, (item, at) =>
        (item.kind === 'architecture' || item.kind === 'database') && item.options.length >= 2 && item.options.filter((option) => option.diagram?.trim()).length < 2
          ? {
              path: `${at}.options`,
              message: `Item ${item.id} is an ${item.kind} decision and ${item.options.filter((option) => option.diagram?.trim()).length} of its ${item.options.length} options have a "diagram", so the board cannot compare the options.`,
              fix: 'Give every option its own "diagram": the picture after choosing it (the item diagram is the shared or current picture). For example, option "winston" adds a Transport node that option "pino" lacks, and Compare options marks it "+ added". Run `npx deciboard example architecture` to see one.'
            }
          : undefined
      )
  },
  {
    id: 'duplicate-option-label',
    describe: 'two options of one item have the same label',
    check: (round) =>
      perItem(round, (item, at) => {
        const labels = item.options.map((option) => labelKey(option.label));
        return new Set(labels).size < labels.length
          ? {
              path: `${at}.options`,
              message: `Item ${item.id} has two options with the label "${item.options[labels.findIndex((label, i) => labels.indexOf(label) !== i)].label}".`,
              fix: 'Give each option its own label; the person chooses by reading it.'
            }
          : undefined;
      })
  },
  {
    id: 'many-recommended',
    describe: 'more than one option of an item is marked "recommended"',
    check: (round) =>
      perItem(round, (item, at) =>
        item.options.filter((option) => option.recommended).length > 1
          ? {
              path: `${at}.options`,
              message: `Item ${item.id} marks ${item.options.filter((option) => option.recommended).length} options as recommended.`,
              fix: 'Recommend one option, or none. Two recommendations say nothing.'
            }
          : undefined
      )
  },
  {
    id: 'single-option',
    describe: 'an item has fewer than 2 options',
    check: (round) =>
      perItem(round, (item, at) =>
        item.options.length < 2
          ? {
              path: `${at}.options`,
              message: `Item ${item.id} has ${item.options.length} option; there is nothing to choose.`,
              fix: 'Add the alternative, or decide it yourself and leave it out of the round.'
            }
          : undefined
      )
  },
  {
    id: 'too-many-items',
    describe: `the round has more than ${ITEM_LIMIT} items`,
    check: (round) =>
      round.items.length > ITEM_LIMIT
        ? [
            {
              path: 'items',
              message: `The round has ${round.items.length} items (the limit is ${ITEM_LIMIT}).`,
              fix: 'Split it into two rounds, or decide the small ones yourself.'
            }
          ]
        : []
  },
  {
    id: 'language-missing',
    describe: 'the text of the round is Vietnamese and "language" is not set',
    check: (round) =>
      round.language === undefined && looksVietnamese(round)
        ? [
            {
              path: 'language',
              message: 'The text of the round looks Vietnamese, but "language" is not set, so the words of the board (buttons, labels, status bar) stay English.',
              fix: 'Add "language": "vi" at the top of the round (the board has words for "en" and "vi"; the default is "en").'
            }
          ]
        : []
  },
  {
    id: 'ui-without-mock',
    describe: 'a ui item has no option with "ops" or a "preview": nothing changes on the page',
    check: (round) =>
      perItem(round, (item, at) =>
        item.kind === 'ui' && !item.options.some((option) => (option.ops?.length ?? 0) > 0 || option.preview?.url || option.preview?.state || option.preview?.image)
          ? {
              path: `${at}.options`,
              message: `Item ${item.id} is a ui decision and no option changes the page (no "ops", no "preview"), so the person would choose from a description${item.diagram ? ' and a diagram' : ''}.`,
              fix: 'Give each option "ops" on selectors that exist in the real page (setText, setAttr, addClass, removeClass; find them in the app source) and present with --target <address of the running app>. A diagram is not a mock of a page.'
            }
          : undefined
      )
  },
  {
    id: 'same-ops',
    describe: 'two options of an item change the page in exactly the same way (the same "ops" and "preview")',
    check: (round) =>
      perItem(round, (item, at) => {
        const seen = new Map<string, string>();
        for (const option of item.options) {
          const effect = effectOf(option);
          const first = effect === undefined ? undefined : seen.get(effect);
          if (effect !== undefined && first !== undefined) {
            return {
              path: `${at}.options`,
              message: `Item ${item.id}: options "${first}" and "${option.value}" change the page in exactly the same way (the same "ops" and "preview"), so choosing between them shows the person no difference.`,
              fix: 'Give each option its own "ops" (or "preview"), or merge the two options.'
            };
          }
          if (effect !== undefined) seen.set(effect, option.value);
        }
        return undefined;
      })
  },
  ...HTML_RULES, ...LABEL_RULES // plan-exempt — a small part of issue 15. living-docs-exempt — a list
];

/**
 * Every quality problem of a round that already passed the schema, each with a place and a fix. A rule named in `promoted` is an
 * error; every other rule is a warning.
 */
export function lintRound(round: Round, promoted: readonly string[] = PROMOTED_RULES): Finding[] {
  return RULES.flatMap((rule) =>
    rule.check(round).map((problem) => ({
      rule: rule.id,
      severity: promoted.includes(rule.id) ? ('error' as const) : ('warning' as const),
      ...problem
    }))
  );
}

/** The text of findings for a person or an agent: one block each, with the fix. */
export function findingsText(findings: readonly Finding[]): string {
  return findings.map((f) => `${f.severity} [${f.rule}] ${f.path}: ${f.message}\n  Fix: ${f.fix}`).join('\n');
}
