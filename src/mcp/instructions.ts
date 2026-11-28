import { DIAGRAM_RULE_TEXT, REVISION_RULE_TEXT, UI_RULE_TEXT } from '../cli/enable';

/**
 * What the MCP server tells a client when it connects (the `instructions` of the handshake), so a provider that never got a rule file
 * (`deciboard enable`) still knows when to call the tool and how to build a round. The rules are the ones the rule files carry.
 */
export const MCP_INSTRUCTIONS = [
  'Deciboard puts a decision on an interactive board and waits for the person to decide.',
  'Whenever a task needs a choice between 2 or more options (system architecture, database schema, or how a UI looks or reads), call `deciboard_present_round` instead of asking a multiple-choice question in chat, and do not implement anything that depends on the choice until the decisions are back.',
  'Write a round file first: `npx deciboard example <architecture|database|ui>` prints a valid one to copy, and `deciboard_validate_round` checks it. The present tool blocks until the person presses Submit and returns the decisions.',
  `Diagrams: ${DIAGRAM_RULE_TEXT}`,
  `UI: ${UI_RULE_TEXT}`,
  `Revisions: ${REVISION_RULE_TEXT}`
].join('\n\n');

/** The one-sentence description of the present tool: when to call it, and what comes back. */
export const PRESENT_TOOL_DESCRIPTION =
  'Present a decision (architecture, database or UI) to the person on an interactive board and wait: returns their decisions. Call it instead of asking a multiple-choice question in chat. Needs a round file (see the server instructions); give `target` for a UI decision so it is shown on the real page.';
