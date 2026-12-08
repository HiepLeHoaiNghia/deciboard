// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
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
  `Revisions: ${REVISION_RULE_TEXT}`,
  'Sharing: to let someone outside this machine (for example a PM) decide on a running board that has a public address, call `deciboard_share_create`. It only ASKS; the person must press Allow on the board, and you get the link only then. Never tell the person a link exists before it returns `allowed`. `deciboard_share_list` and `deciboard_share_revoke` show and close links.',
  'Tunnel: a share link lasts between runs only on an address that does not change. `deciboard_tunnel_setup` builds a Cloudflare named tunnel to the board\'s port. It goes as far as it can and stops at what only the person can do (install cloudflared, the browser login, the address). When it returns `ready: false`, tell the person the `next` sentence in your own words, wait for them, then call it again with the same arguments: it continues. Ask for the address; never invent one, and never ask for a Cloudflare password.'
].join('\n\n');

/** The one-sentence description of the present tool: when to call it, and what comes back. */
export const PRESENT_TOOL_DESCRIPTION =
  'Present a decision (architecture, database or UI) to the person on an interactive board and wait: returns their decisions. Call it instead of asking a multiple-choice question in chat. Needs a round file (see the server instructions); give `target` for a UI decision so it is shown on the real page.';
