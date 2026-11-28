import type { LintRule } from './round-lint';

export const OPTION_LABEL_LIMIT = 70;
export const EDGE_LABEL_LIMIT = 30;

/** `A -> B: label`, `A --> B: label`, `A => B: label`, `A 1--* B: label`: the text after the last colon of a line that holds an arrow. */
const ARROW_LINE = /^.*?\s*(?:=>|-->|->|\*--\*|1--\*|\*--1|1--1|--)\s*[^:：]*[:：]\s*(.+)$/;

const edgeLabelsOf = (diagram: string | undefined): string[] =>
  (diagram ?? '')
    .split('\n')
    .flatMap((line) => ARROW_LINE.exec(line.trim())?.[1].trim() ?? [])
    .filter(Boolean);

export const LABEL_RULES: readonly LintRule[] = [
  {
    id: 'option-label-too-long',
    describe: `an option "label" is longer than ${OPTION_LABEL_LIMIT} characters`,
    check: (round) =>
      round.items.flatMap((item, index) =>
        item.options.flatMap((option, position) =>
          option.label.length > OPTION_LABEL_LIMIT
            ? [
                {
                  path: `items[${index}].options[${position}].label`,
                  message: `Item ${item.id}, option "${option.value}": the label is ${option.label.length} characters (the limit is ${OPTION_LABEL_LIMIT}); the person reads every label to choose.`,
                  fix: 'Keep the name and the one fact that sets it apart, for example "GraphQL (client picks fields per query)"; move the rest into "example" or a preview.'
                }
              ]
            : []
        )
      )
  },
  {
    id: 'edge-label-too-long',
    describe: `a label on a diagram edge is longer than ${EDGE_LABEL_LIMIT} characters`,
    check: (round) =>
      round.items.flatMap((item, index) =>
        [
          { at: `items[${index}].diagram`, diagram: item.diagram },
          ...item.options.map((option, position) => ({ at: `items[${index}].options[${position}].diagram`, diagram: option.diagram }))
        ].flatMap(({ at, diagram }) => {
          const label = edgeLabelsOf(diagram).find((text) => text.length > EDGE_LABEL_LIMIT);
          return label
            ? [
                {
                  path: at,
                  message: `Item ${item.id}: the edge label "${label.slice(0, 40)}${label.length > 40 ? '…' : ''}" is ${label.length} characters (the limit is ${EDGE_LABEL_LIMIT}); a long label widens the whole diagram.`,
                  fix: 'Name the edge in a few words ("query with full fields", "write one JSON line"); put the detail in the option label or "example".'
                }
              ]
            : [];
        })
      )
  }
];
