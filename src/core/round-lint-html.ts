// living-docs-exempt — this repo has no docs/features; docs/round-quality.md is updated in the same change. plan-exempt — a small part of issue 15
import { droppedTagsIn } from './ops-html';
import type { LintRule } from './round-lint';

export const HTML_RULES: readonly LintRule[] = [
  {
    id: 'dropped-html',
    describe: 'the "html" of an insert or replaceWith has an element the page removes (style, script, iframe, link, meta...)',
    check: (round) =>
      round.items.flatMap((item, index) =>
        item.options.flatMap((option, position) =>
          (option.ops ?? []).flatMap((op, at) => {
            if (op.op !== 'insert' && op.op !== 'replaceWith') return [];
            const dropped = droppedTagsIn(op.html);
            return dropped.length === 0
              ? []
              : [
                  {
                    path: `items[${index}].options[${position}].ops[${at}].html`,
                    message: `Item ${item.id}, option "${option.value}": the html of the ${op.op} has ${dropped.map((name) => `<${name}>`).join(', ')}, which the page removes with what is inside it (it can run, load or restyle), so it has no effect; the rest of the html is applied.`, // plan-exempt — a small part of issue 15. living-docs-exempt — message text
                    fix: 'Keep to elements that show something (div, span, p, button, img, svg...). To restyle, switch a class the app already has with addClass / removeClass, or set the "style" attribute with setAttr; a <style> or <script> is never applied.'
                  }
                ];
          })
        )
      )
  }
];
