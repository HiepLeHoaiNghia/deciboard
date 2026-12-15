// living-docs-exempt — this repo has no docs/features; docs/round-quality.md and the skill describe the field. plan-exempt — a small part of issue 15
import type { Item, Round } from './round-types';

/** How faithful the picture of an item is: `real` is the running app (`--target`), `sketch` is an approximation the person should not take for the app. */
export const FIDELITIES = ['real', 'sketch'] as const;
export type Fidelity = (typeof FIDELITIES)[number];

/** What an item says about its picture, else what its round says; `undefined` when neither does. */
export const fidelityOf = (round: Pick<Round, 'fidelity'>, item: Pick<Item, 'fidelity'>): Fidelity | undefined => item.fidelity ?? round.fidelity;
