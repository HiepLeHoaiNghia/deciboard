// living-docs-exempt — this repo has no docs/features; docs/item-steps.md describes it. plan-exempt — a small part of issue 15
import type { PageStep } from '../core/round-types';

/** How long the page gets to draw after each step: a single-page app renders a moment after a click or an input. */
export const STEP_PAUSE_MS = 80;

/** Fields a person types words in; a password, a file, a checkbox and the like are not typed into. */
const TEXT_TYPES = ['', 'text', 'search', 'email', 'url', 'tel', 'number'];

/** The first element a selector finds that is not part of the board's own layer; a selector the browser rejects finds nothing. */
function firstOf(doc: Document, selector: string, own: (node: Element) => boolean): Element | undefined {
  try {
    return Array.from(doc.querySelectorAll(selector)).find((element) => !own(element));
  } catch {
    return undefined;
  }
}

/** Puts `text` in a field the way typing does: through the setter the page's framework does not replace, then `input` and `change`. */
function typeInto(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set;
  if (setter) {
    setter.call(field, text);
  } else {
    field.value = text;
  }
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

/** One step. A selector that finds nothing, or a field that is not a text field, does nothing: the probe reports the selector. */
function stepOnce(doc: Document, step: PageStep, own: (node: Element) => boolean): void {
  if ('click' in step) {
    const target = firstOf(doc, step.click, own);
    if (target instanceof HTMLElement) {
      target.click();
    }
    return;
  }
  const field = firstOf(doc, step.type, own);
  if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && TEXT_TYPES.includes(field.type))) {
    typeInto(field, step.text);
  }
}

/** Does the steps in order, with a pause after each one so the page can draw what it changed. Resolves when the last pause is over. */
export async function runSteps(doc: Document, steps: readonly PageStep[], own: (node: Element) => boolean, pause = STEP_PAUSE_MS): Promise<void> {
  for (const step of steps) {
    stepOnce(doc, step, own);
    await new Promise<void>((done) => setTimeout(done, pause));
  }
}
