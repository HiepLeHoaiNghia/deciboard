/** The answer value of "I have no preference": an answer in its own right, and the one a note alone creates. */
export const NONE = 'none';

// The type names the rest of the core (and every host) imports are unchanged; they are now inferred from `roundSchema`.
export type { Conflict, Group, Highlight, Item, Op, Option, PageStep, Preview, Round } from './round-schema';

export type Answer = { answer: string; note: string; timestamp: string };

/** The answers of one round, by item id. An item that is not here is unanswered. */
export type Answers = Record<string, Answer>;
