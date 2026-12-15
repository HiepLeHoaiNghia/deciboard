// living-docs-exempt — this repo has no docs/features; docs/round-quality.md lists the rules. plan-exempt — a small part of issue 15
import { FIDELITY_RULES } from './round-lint-fidelity';
import { HTML_RULES } from './round-lint-html';
import { LABEL_RULES } from './round-lint-labels';

/** The rules that live in files of their own, in the order `validate --list-rules` prints them after the ones in `round-lint.ts`. */
export const EXTRA_RULES = [...HTML_RULES, ...FIDELITY_RULES, ...LABEL_RULES];
