// living-docs-exempt — this repo has no docs/features; docs/round-quality.md describes the rule that uses it. plan-exempt — a small part of issue 15
/**
 * The elements the page removes, with what is inside them, from the `html` of an `insert` or a `replaceWith`: they can run, load, restyle or
 * redirect, and a round is written by an agent. One list, read by the sanitizer of the page (`src/page/ops-sanitize.ts`) and by the rule of
 * `validate` that tells the agent before it finds out on the board.
 */
export const DROPPED_TAGS =
  'script style iframe frame frameset object embed applet base meta link noscript template animate set animatetransform animatemotion foreignobject use image video audio canvas math';

const DROPPED: Record<string, true> = Object.fromEntries(DROPPED_TAGS.split(' ').map((name) => [name, true as const]));

/** The names (lowercase, once each, in order of appearance) of the elements in `html` that the page removes. */
export function droppedTagsIn(html: string): string[] {
  const found: string[] = [];
  for (const match of html.matchAll(/<\s*([a-z][a-z0-9-]*)/gi)) {
    const name = match[1].toLowerCase();
    if (DROPPED[name] && !found.includes(name)) found.push(name);
  }
  return found;
}
