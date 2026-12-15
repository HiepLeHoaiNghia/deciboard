import type { PreviewState } from './protocol';
import { type Answers, NONE, type Op, type PageStep, type Round } from './round-types'; // plan-exempt — a small part of issue 15. living-docs-exempt — docs/item-steps.md

/** Panel to page. Any host that can pass JSON (postMessage to an iframe, a Storybook channel, a WebSocket) can carry them. */
export type PanelToPage =
  /** Outline every element `target` (a CSS selector) finds, with `label` beside it; `pulse` marks a Show me; `accent` is the colour of the outline's accent ring and label (left out: the default accent). */
  | { type: 'show'; target: string; label: string; pulse: boolean; accent?: string }
  /** Set an effect the page reads (`O5` → `longest`); `null` removes it. */
  | { type: 'setEffect'; key: string; value: string | null }
  /**
   * Open another state of the page. `state` is an address (`/ui/work/index.html?state=thread`) or a query (`?view=running`) the page
   * puts in its address without a reload. A page that handled it answers `navigated`; a page that did not stays as it was.
   */
  | { type: 'navigate'; state: string }
  /**
   * Do what an item says to put a single-page app into its state: click and type, in order, once. The messages after this one (`applyOps`,
   * `show`, `probe`) wait until the steps are done, so the operations of the item land on the state the steps made.
   */
  | { type: 'runSteps'; itemId: string; steps: PageStep[] }
  /** Tier 1: apply the operations of the chosen option of an item. Applying the same item again replaces its previous ones. */
  | { type: 'applyOps'; itemId: string; ops: Op[] }
  /** Tier 1: undo the operations of an item. */
  | { type: 'clearOps'; itemId: string }
  /** Count the elements each CSS selector finds now, without drawing or changing anything; the page answers `probed`. */
  | { type: 'probe'; selectors: string[] }
  /** Remove every outline and every effect (the operations of items stay until `clearOps`). */
  | { type: 'clear' };

/** Page to panel. */
export type PageToPanel =
  /** The page has loaded and listens: the panel then sends its current state. `state` is its address (path and search) now. */
  | { type: 'ready'; state?: string }
  /** The effect keys this page reads, so the panel can tell an item that changes nothing here. */
  | { type: 'effectsSupported'; keys: string[] }
  /** How many elements `target` found after a `show`: 0 says the item is not on this state. */
  | { type: 'targetsFound'; target: string; count: number }
  /** After `applyOps`: how many nodes the operations matched in all, and the selectors that matched none. */
  | { type: 'opsApplied'; itemId: string; matched: number; missed: string[] }
  /** The page handled a `navigate` (a listener said so with `preventDefault()`): it now shows `state`. No reply means nobody handled it. */
  | { type: 'navigated'; state: string }
  /** The address of the page changed (a handled `navigate`, or back and forward): path and search, as `location` has them. */
  | { type: 'stateChanged'; state: string }
  /** The answer to `probe`: how many elements each selector found (0 is a selector that matches nothing on this page now). */
  | { type: 'probed'; found: { selector: string; count: number }[] };

/** What a postMessage carries: the marker `source` says which side wrote it, so a page ignores every other message. */
export const BOARD_SOURCE = 'review-board';
export const PAGE_SOURCE = 'review-board-page';

type Envelope<Source extends string, Message> = { source: Source; message: Message };

export const toPage = (message: PanelToPage): Envelope<typeof BOARD_SOURCE, PanelToPage> => ({
  source: BOARD_SOURCE,
  message
});
export const toPanel = (message: PageToPanel): Envelope<typeof PAGE_SOURCE, PageToPanel> => ({
  source: PAGE_SOURCE,
  message
});

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is string => typeof value === 'string';
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);

/** Whether the payload of an op has the one thing the page needs to act on it; the page still refuses what it cannot do. */
const isOp = (value: unknown): value is Op => isObject(value) && isText(value.op) && isText(value.selector);

/** A step is a click on a selector, or a text typed in the field a selector finds. */
const isStep = (value: unknown): value is PageStep =>
  isObject(value) && ((isText(value.click) && value.type === undefined) || (isText(value.type) && isText(value.text) && value.click === undefined));

function isPanelMessage(message: Record<string, unknown>): boolean {
  switch (message.type) {
    case 'show':
      return (
        isText(message.target) &&
        isText(message.label) &&
        typeof message.pulse === 'boolean' &&
        (message.accent === undefined || isText(message.accent))
      );
    case 'setEffect':
      return isText(message.key) && (message.value === null || isText(message.value));
    case 'navigate':
      return isText(message.state);
    case 'runSteps':
      return isText(message.itemId) && Array.isArray(message.steps) && message.steps.length <= 10 && message.steps.every(isStep);
    case 'applyOps':
      return isText(message.itemId) && Array.isArray(message.ops) && message.ops.every(isOp);
    case 'clearOps':
      return isText(message.itemId);
    case 'probe':
      return isTexts(message.selectors);
    case 'clear':
      return true;
    default:
      return false;
  }
}

function isPageMessage(message: Record<string, unknown>): boolean {
  switch (message.type) {
    case 'ready':
      return message.state === undefined || isText(message.state);
    case 'navigated':
    case 'stateChanged':
      return isText(message.state);
    case 'effectsSupported':
      return isTexts(message.keys);
    case 'targetsFound':
      return isText(message.target) && typeof message.count === 'number';
    case 'opsApplied':
      return isText(message.itemId) && typeof message.matched === 'number' && isTexts(message.missed);
    case 'probed':
      return Array.isArray(message.found) && message.found.every((entry) => isObject(entry) && isText(entry.selector) && typeof entry.count === 'number');
    default:
      return false;
  }
}

function unwrap<Message>(
  data: unknown,
  source: string,
  valid: (message: Record<string, unknown>) => boolean
): Message | null {
  if (!isObject(data) || data.source !== source || !isObject(data.message) || !valid(data.message)) {
    return null;
  }
  return data.message as Message;
}

/** The message a page reads from a `postMessage` payload; `null` for anything that is not a well-formed message of the panel. */
export const fromBoard = (data: unknown): PanelToPage | null => unwrap<PanelToPage>(data, BOARD_SOURCE, isPanelMessage);
/** The message a panel reads from a `postMessage` payload; `null` for anything that is not a well-formed message of the page. */
export const fromPage = (data: unknown): PageToPanel | null => unwrap<PageToPanel>(data, PAGE_SOURCE, isPageMessage);

/**
 * The tier-1 operations of the chosen option, by item id. An item whose options carry operations but has no option chosen (or "no
 * preference", or an option with none) maps to `[]`, so the page undoes what an earlier answer applied.
 */
export function opsOf(round: Round, answers: Answers): Record<string, Op[]> {
  const result: Record<string, Op[]> = {};
  for (const item of round.items) {
    if (!item.options.some((option) => option.ops && option.ops.length > 0)) {
      continue;
    }
    const given = answers[item.id]?.answer;
    const chosen = given && given !== NONE ? item.options.find((option) => option.value === given) : undefined;
    result[item.id] = chosen?.ops ?? [];
  }
  return result;
}

/**
 * The aggregate state of the panel as the messages a host receives: `clear`, then every effect, then the operations of each item
 * (`applyOps`, or `clearOps` when it has none), then Show me and each mark: the operations first, so an outline measures the page
 * as the answers leave it.
 */
export function messagesOf(state: PreviewState): PanelToPage[] {
  const effects = Object.entries(state.effects.fx).map(([key, value]): PanelToPage => ({
    type: 'setEffect',
    key,
    value
  }));
  const ops = Object.entries(state.ops ?? {}).map(([itemId, list]): PanelToPage =>
    list.length > 0 ? { type: 'applyOps', itemId, ops: list } : { type: 'clearOps', itemId }
  );
  const accent = state.accent === undefined ? {} : { accent: state.accent };
  const shown: PanelToPage[] = [
    ...(state.show
      ? [{ type: 'show' as const, target: state.show.selector, label: state.show.text, pulse: true, ...accent }]
      : []),
    ...state.marks.map((mark) => ({
      type: 'show' as const,
      target: mark.selector,
      label: mark.text,
      pulse: false,
      ...accent
    }))
  ];
  return [{ type: 'clear' }, ...effects, ...ops, ...shown];
}

/**
 * The `runSteps` of an item that has steps not yet done on this page load, else nothing. `done` holds the ids and is filled here; the host
 * empties it when the page says `ready` again.
 */
export function stepsOf(round: Round, itemId: string, done: Set<string>): PanelToPage[] {
  const steps = done.has(itemId) ? undefined : round.items.find((item) => item.id === itemId)?.steps;
  if (!steps) {
    return [];
  }
  done.add(itemId);
  return [{ type: 'runSteps', itemId, steps }];
}

/**
 * `messages` with the steps of an item (`stepsOf`) before its first `applyOps`. The page waits for the steps, so the operations land on
 * the state they made.
 */
export const withSteps = (round: Round, messages: readonly PanelToPage[], done: Set<string>): PanelToPage[] =>
  messages.flatMap((message): PanelToPage[] => (message.type === 'applyOps' ? [...stepsOf(round, message.itemId, done), message] : [message])); // plan-exempt — a small part of issue 15. living-docs-exempt — docs/item-steps.md
