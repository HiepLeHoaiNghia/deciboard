import { z } from 'zod';
import { FIDELITIES } from './fidelity'; // plan-exempt — a small part of issue 15. living-docs-exempt — docs/round-quality.md
import { checkAccent } from './highlight-color';
import { DEFAULT_ACCENT } from './outline-colors';
import { crossChecks } from './round-checks';

/** Text that is not blank: an empty string and a string of spaces are both refused. */
const filled = z.string().regex(/\S/);

const selector = filled.describe('CSS selector of the elements on the page this operation acts on.');

/**
 * Tier 1: one operation on the page, found by CSS selector. `reorder` orders the matched siblings by the numeric value of the
 * attribute `by`.
 */
export const opSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.enum(['hide', 'show']), selector }),
  z.strictObject({ op: z.literal('setText'), selector, text: z.string().describe('The new text of the elements.') }),
  z.strictObject({
    op: z.literal('setAttr'),
    selector,
    name: filled.describe('The attribute to set.'),
    value: z.string().describe('The value of the attribute.')
  }),
  z.strictObject({
    op: z.enum(['addClass', 'removeClass']),
    selector,
    className: filled.describe('The class to add or remove.')
  }),
  z.strictObject({
    op: z.literal('reorder'),
    selector,
    by: filled.describe('The attribute whose numeric value orders the matched siblings.'),
    dir: z.enum(['asc', 'desc']).describe('`asc` puts the smallest value first, `desc` the largest.')
  }),
  z.strictObject({
    op: z.literal('replaceWith'),
    selector,
    html: z.string().describe('The HTML (or plain text) that replaces the matched elements.')
  }),
  z.strictObject({
    op: z.literal('insert'),
    selector,
    where: z
      .enum(['before', 'after', 'prepend', 'append'])
      .describe('Where the new HTML goes: `before` or `after` each matched element, or as its first (`prepend`) or last (`append`) child.'),
    html: z.string().describe('The HTML (or plain text) of the new element, for something the page does not have yet. Every match gets its own copy.')
  })
]);

/**
 * The frame is an iframe: a `javascript:` or `data:` address would run in the page of the board. Control characters are dropped first,
 * because a browser ignores tabs and line breaks inside a scheme (`java\tscript:`).
 */
const isFramableUrl = (value: string): boolean => {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value.replace(/[\u0000-\u0020]/g, ''))?.[1];
  return scheme === undefined || /^https?$/i.test(scheme);
};

/** A different page, state or picture shown in the frame while the option is chosen; at least one of the three. */
export const previewSchema = z.strictObject({
  url: filled.refine(isFramableUrl, 'Use an http or https address, or a path.').optional().describe('Another URL to show in the frame.'),
  state: filled.optional().describe('Another state of the page (a story id, a route).'),
  image: filled.optional().describe('A picture to show instead of the page.')
});

export const optionSchema = z.strictObject({
  value: filled.describe(
    'The answer this option records, unique inside its item (for example `yes`). `none` is reserved for "no preference".'
  ),
  label: filled.describe('The words the person reads for this option.'),
  recommended: z.boolean().optional().describe('Tagged "Recommended" on the board.'),
  needsNote: z
    .boolean()
    .optional()
    .describe('Choosing this option needs a note: the export refuses an empty one and names the item.'),
  ops: z
    .array(opSchema)
    .optional()
    .describe(
      'Tier 1: operations on the page, found by CSS selector, applied while this option is chosen and undone when it changes.'
    ),
  preview: previewSchema
    .optional()
    .describe('Tier 1: a different URL, state or image shown in the frame while this option is chosen.'),
  diagram: z
    .string()
    .optional()
    .describe('The diagram corresponding to choosing this option — every choice changes the picture.')
});

/** A place on the page a component item outlines (Highlight), and the name its label carries. */
export const highlightSchema = z.strictObject({
  selector: filled.describe('CSS selector of the places to outline.'),
  label: filled.describe('The name the outline carries.')
});

/**
 * One thing done on the page, once, before the operations of an item apply: for a single-page app whose state has no address. `click`
 * presses the first element the selector finds; `type` puts `text` in the first input or textarea it finds (as if typed: the page gets `input` and `change`).
 */
export const stepSchema = z.union([
  z.strictObject({ click: filled.describe('CSS selector of the element to click (the first match).') }),
  z.strictObject({
    type: filled.describe('CSS selector of the input or textarea to type in (the first match).'),
    text: z.string().max(500).describe('The text to put in it.')
  })
]); // plan-exempt — a small part of issue 15. living-docs-exempt — README, the skill and docs/item-steps.md

export const itemSchema = z.strictObject({
  id: filled.describe('The id the person and the export use (`O-1`, `C-3`), unique in the round.'),
  group: filled.describe('The id of a group of the round.'),
  question: filled.describe('What is asked.'),
  summary: filled
    .optional()
    .describe('One line the person can decide from, up to 160 characters (`validate` warns above that). Without it the board shows the first sentence of `why`.'),
  why: z.string().optional().describe('Why the recommendation is what it is, when the question needs it.'),
  diagram: z
    .string()
    .optional()
    .describe('A diagram in concise DSL format (flow or er) rendered by the Editorial Diagram Renderer.'),
  kind: z
    .enum(['ui', 'architecture', 'database', 'system', 'general'])
    .optional()
    .describe('Item domain classification: "ui" requires real web target; "architecture"/"database" requires diagram.'),
  story: filled.optional().describe('Storybook only: the id of the story that shows the item (`pages-work--running`).'),
  where: filled.describe('The line under Show me: which state or screen of the page, in words.'),
  target: filled.optional().describe('CSS selector of the place on the page that Show me outlines. Required for kind: "ui".'),
  fidelity: z.enum(FIDELITIES).optional().describe('How faithful the picture of this item is: `real` (the running app, presented with `--target`) or `sketch` (an approximation; the board tells the person it is not the app). Overrides the `fidelity` of the round.'),
  steps: z
    .array(stepSchema)
    .min(1)
    .max(10)
    .optional()
    .describe(
      'For a single-page app whose state has no address: what to click and type on the page, in this order, before the operations of this item apply (`{"type": "input[type=text]", "text": "giao hang"}`, `{"click": "aside button:nth-of-type(2)"}`). Run once per page load, on the page under review (`--target`), so present on a dev server, never on one with real data. Their selectors are checked like the others and an unmatched one is reported.'
    ),
  state: filled
    .optional()
    .describe(
      "The state of the page the item is about, as an address relative to the target: a query (`?state=thread`: it changes only the parameters it names) or a path (`/ui/work/other.html?x=1`). Show me and an answer open it; the item's operations apply only while the page shows it. Left out, the item is on whatever the page shows."
    ),
  options: z.array(optionSchema).min(1).describe('The answers to choose from; at least one.'),
  example: filled.describe('One concrete example of what the options change.'),
  onScreen: filled.describe('The "On the screen" line: what changes when an option is chosen.'),
  effect: filled.optional().describe('The key of the effect the page reads (`O5`); optional for architecture/DB items.'),
  highlight: highlightSchema.optional().describe('Component items: outline every place the component is used.'),
  today: z
    .record(z.string(), z.string())
    .optional()
    .describe("Component items: the file and line of today's version of each place, by place name."),
  tier: z
    .literal([1, 2, 3])
    .optional()
    .describe('How the effect is shown: 1 by `ops` and `preview` alone, 2 by a page script, 3 by an adapter.')
});

export const groupSchema = z.strictObject({
  id: filled.describe('The id items name in `group`, unique in the round.'),
  label: filled.describe('The heading of the group.'),
  how: filled.describe('The how-to line under the heading.')
});

/** Two answers that cannot both be true: `a` and `b` are `[item id, option value]`. */
export const conflictSchema = z.strictObject({
  a: z.tuple([filled, filled]).describe('`[item id, option value]`.'),
  b: z.tuple([filled, filled]).describe('`[item id, option value]`, of a different item.'),
  say: filled.describe('Why the two answers cannot both stand, as the refusal reads it.')
});

/** The look of the outline Show me draws on the page under review: its accent colour. Every other part of the outline is fixed. */
export const roundHighlightSchema = z.strictObject({
  color: z
    .string()
    .superRefine((text, context) => {
      // `in` narrows the same under the web package's looser compiler settings (a boolean discriminant does not narrow there).
      const result = checkAccent(text);
      if ('fix' in result) {
        context.addIssue({ code: 'custom', message: result.message, params: { fix: result.fix } });
      }
    })
    .optional()
    .describe(
      `The accent colour of the outline and its label (default ${DEFAULT_ACCENT}), as #rgb, #rrggbb, an rgb function or an hsl function. It needs 4.5:1 or more against white, the colour of the label text; var(), url() and every other form are refused.`
    )
});

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/** Where a round comes from. Every field is optional; `repo`, `branch` and `createdAt` are filled in by `open` and the MCP tool when absent (never written to the file). */
export const metaSchema = z.strictObject({
  project: filled.optional().describe('The project the decision belongs to (`acme`).'),
  agent: filled.optional().describe('The agent that asked (`claude`, `codex`).'),
  repo: filled.optional().describe('The repository folder name. Filled from git when absent.'),
  branch: filled.optional().describe('The git branch. Filled from git when absent.'),
  ticket: filled.optional().describe('The ticket or issue the decision is for (`GH-12`).'),
  supersedes: filled.optional().describe('The id of the round this one replaces. The history marks the older round as superseded.'),
  createdAt: z
    .string()
    .superRefine((text, context) => {
      if (!ISO_8601.test(text) || Number.isNaN(Date.parse(text))) {
        context.addIssue({
          code: 'custom',
          message: `"${text}" is not an ISO 8601 date and time with a zone.`,
          params: { fix: 'Write it like 2026-11-09T10:00:00Z or 2026-11-09T17:00:00+07:00 (ISO 8601, with a zone).' }
        });
      }
    })
    .optional()
    .describe('When the round was created, ISO 8601 with a zone. Filled with the time the board opens when absent.')
});
/** The languages the board has words for. */
export const LANGUAGES = ['en', 'vi'] as const;
export type Language = (typeof LANGUAGES)[number];

/** A round of decisions. Cross-item rules (unique ids, known groups, conflicts that name real answers) are in `round-checks.ts`. */
export const roundSchema = z
  .strictObject({
    $schema: z.string().optional().describe('The JSON Schema of this file, for an editor.'),
    id: filled.describe('The id of the round (`r3`); answers are kept per round id.'),
    title: filled.describe('The title of the round.'),
    how: filled.describe('How to answer, as the board shows it above the first item.'),
    noPreference: filled.describe('The wording of the "no preference" answer.'),
    groups: z.array(groupSchema).min(1).describe('The groups items belong to; at least one.'),
    items: z.array(itemSchema).min(1).describe('The things to decide, in order; at least one.'),
    conflicts: z.array(conflictSchema).default([]).describe('Pairs of answers the export refuses together.'),
    highlight: roundHighlightSchema.optional().describe('How the outline of Show me looks on the page under review.'),
    meta: metaSchema.optional().describe('Which project, repo, branch, agent and ticket the round belongs to.'),
    language: z.enum(LANGUAGES).optional().describe('The language of the words of the board: buttons, labels, status bar (`en` or `vi`; default `en`). Set it to match the text of the round: a Vietnamese round without `"language": "vi"` shows a board that mixes both. The text of the round is shown as written.'),
    fidelity: z.enum(FIDELITIES).optional().describe('How faithful the pictures of the items are, for every item that does not say: `real` (the running app, presented with `--target`) or `sketch` (an approximation; the board tells the person it is not the app).')
  })
  .superRefine((round, context) => {
    for (const { path, message, fix } of crossChecks(round)) {
      context.addIssue({ code: 'custom', path, message, params: { fix } });
    }
  });

export type Op = z.infer<typeof opSchema>;
export type PageStep = z.infer<typeof stepSchema>;
export type Preview = z.infer<typeof previewSchema>;
export type Option = z.infer<typeof optionSchema>;
export type Highlight = z.infer<typeof highlightSchema>;
export type RoundHighlight = z.infer<typeof roundHighlightSchema>;
export type Item = z.infer<typeof itemSchema>;
export type Group = z.infer<typeof groupSchema>;
export type Conflict = z.infer<typeof conflictSchema>;
export type Round = z.infer<typeof roundSchema>;
