/**
 * Ids of the quality rules that are **errors** (they stop `ask` and the MCP tool). Empty on purpose: a rule gets in here only after
 * it has caught the same mistake at least twice, and the two cases are written down in docs/round-quality.md. Every other rule is a warning.
 */
export const PROMOTED_RULES: readonly string[] = [];
