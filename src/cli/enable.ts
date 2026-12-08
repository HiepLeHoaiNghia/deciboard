// living-docs-exempt — this repo has no docs/features; docs/revision-requests.md is updated in the same change.
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { EXAMPLE_RULE_TEXT } from './example';
import { symlinkOnWay } from './safe-path';
import { resolveUserPath, userPathsFrom } from './user-paths';

export const START_MARKER = '<!-- [deciboard-managed-rule: start] -->';
export const END_MARKER = '<!-- [deciboard-managed-rule: end] -->';

export const REVISION_RULE_TEXT =
  'Every decision in the result has an `intent`. `decided`: build on it. `decided-with-note`: build on it AND apply its `note` (the note is binding, not advice). `change-requested`: the person wants it revised first. If the result says `status: "revision-requested"` (`ask` also ends with exit code 6), the person pressed the final button with change requests standing and has not confirmed the round: BUILD NOTHING, not even the items that are `decided`. Revise only the items named in `feedback` (each has `reasons` and a `note`, either may be empty), in the round file (keep every other item and every item id), then present it again. Only `status: "answered"` means build.';
export const DIAGRAM_RULE_TEXT =
  'For an architecture or database decision give EVERY option its own `diagram` (the picture after choosing it); the item `diagram` is the shared or current picture. The board then offers Compare options, which marks what differs between two options (`+` only in B, `-` only in A, `~` changed). Example: option "winston" adds a Transport node that option "pino" lacks, so Compare shows `+ Transport`. `npx deciboard example architecture` shows it. Keep labels short: an option label up to 70 characters, an edge label up to 30 (`query with full fields`, not a sentence).';
export const UI_RULE_TEXT =
  'A UI decision (how a page looks or reads: wording, layout, colour, a component) MUST be shown on the REAL page, never as a diagram and never as a page you made up, and without waiting to be asked: run `ask` with `--target <address of the running app>` (the MCP tool takes `target`; start the dev server if it is not running, and if you cannot, tell the person in one sentence instead of drawing a diagram), find the real selectors in the app source (class, id, `data-testid`), and give every option `ops` on them (`setText`, `setAttr`, `addClass`, `removeClass`; to add something the page does not have yet use `insert` with `where` before, after, prepend or append; `replaceWith` swaps a real element for HTML you wrote, so it is the least faithful: prefer the others). A page behind a login needs a dev session: add `--cookie "sid=<dev session>"` or `--header "Authorization: Bearer <dev token>"` (the MCP tool takes `cookie` and `headers`), never a real person\'s. If the result has `unmatched`, those selectors found no element on the real page, so the option did not change it: fix them from the source and present the round again before implementing anything. Architecture and database decisions keep a diagram.';
export const CLAUDE_RULE = `${START_MARKER}
<critical>
# Deciboard Decision Gate
RFC 2119: Whenever a task requires choosing between >=2 technical options (System Architecture, DB Schema, or UI DOM):
- NEVER ask conversational multiple-choice questions in text chat.
- MUST formulate a \`round.json\` (shape: \`npx deciboard schema\`) and check it with \`npx deciboard validate <round.json>\`.
- MUST present it with the MCP tool \`deciboard_present_round\` when that tool is available: it blocks until the person answers and returns the decisions.
- Otherwise MUST run ONE blocking command: \`npx deciboard ask <round.json>\`. It opens the board, waits, and prints the decisions as one JSON document on stdout (the board address is the first line on stderr). Exit 4 means the round already has answers: use \`--reuse\` to read them or \`--fresh\` to ask again, never assume.
- MUST NOT end your turn, and MUST NOT implement anything that depends on the decision, until the decisions are back.
- Tell the person the board address (the \`Board:\` line, or the \`url\` in the tool result) in case no browser opened.
- ${UI_RULE_TEXT}
- ${REVISION_RULE_TEXT}
- ${DIAGRAM_RULE_TEXT}
</critical>

${EXAMPLE_RULE_TEXT}
${END_MARKER}`;
export const CURSOR_MDC = `---
description: "MANDATORY: Use Deciboard interactive browser board for technical decisions"
globs: ["**/*"]
alwaysApply: true
---

<instruction>
When proposing architectural tradeoffs, database schema changes, or UI variants:
- DO NOT present textual multiple-choice lists in chat.
- MUST generate a \`round.json\` file conforming to \`npx deciboard schema\`: start from \`npx deciboard example <architecture|database|ui>\` (it prints a valid round), edit it for the decision, check it with \`npx deciboard validate --strict\`, then present it.
- MUST present it with the MCP tool \`deciboard_present_round\` when available (it blocks until answered); otherwise run ONE blocking command: \`npx deciboard ask <round.json>\` (opens the board, waits, prints the decisions as one JSON document; exit 4 = already answered, use \`--reuse\` or \`--fresh\`, never assume).
- MUST NOT continue implementing before the decisions are back, and tell the person the board address.
- ${UI_RULE_TEXT}
- ${REVISION_RULE_TEXT}
- ${DIAGRAM_RULE_TEXT}
</instruction>`;

export const AGENTS_RULE = `${START_MARKER}
## Mandatory Decision Protocol
- **Trigger:** Any task involving 2 or more design choices across architecture, database, or UI.
- **Rule:** Do not poll user via chat text. Formulate \`round.json\` and present it with the MCP tool \`deciboard_present_round\` when available, otherwise run \`npx deciboard ask <round.json>\` (one blocking command that prints the decisions as one JSON document; exit 4 = already answered, use \`--reuse\` or \`--fresh\`, never assume).
- **Barrier:** Do not end your turn, and do not write production code that depends on the decision, until the decisions are back. Tell the person the board address.
- **UI:** ${UI_RULE_TEXT}
- **Revisions:** ${REVISION_RULE_TEXT}
- **Diagrams:** ${DIAGRAM_RULE_TEXT}

${EXAMPLE_RULE_TEXT}
${END_MARKER}`;

export interface RuleTarget {
  name: string;
  relPath: string;
  content: string;
  isStandalone?: boolean;
}

// The user-level paths are the ones each provider reads (Claude Code ~/.claude/CLAUDE.md, Codex ~/.codex/AGENTS.md, Gemini CLI ~/.gemini/GEMINI.md, omp ~/.omp/agent/AGENTS.md); Cursor has no user-level rule file.
export function getTargets(global = false): RuleTarget[] {
  if (global) {
    return [
      { name: 'Claude Code', relPath: '.claude/CLAUDE.md', content: CLAUDE_RULE },
      { name: 'Codex', relPath: '.codex/AGENTS.md', content: AGENTS_RULE },
      { name: 'Gemini CLI', relPath: '.gemini/GEMINI.md', content: AGENTS_RULE },
      { name: 'omp', relPath: '.omp/agent/AGENTS.md', content: AGENTS_RULE }
    ];
  }
  return [
    { name: 'Claude Code', relPath: 'CLAUDE.md', content: CLAUDE_RULE },
    { name: 'Cursor', relPath: '.cursor/rules/deciboard.mdc', content: CURSOR_MDC, isStandalone: true },
    { name: 'Codex, omp and others', relPath: 'AGENTS.md', content: AGENTS_RULE },
    { name: 'Gemini CLI', relPath: 'GEMINI.md', content: AGENTS_RULE }
  ];
}
/**
 * The first well-formed managed block in `text`: an end marker with a start marker before it. A stray start or end marker left by a
 * hand edit is not part of a block, so text beside it is never swallowed.
 */
function findBlock(text: string): { startIdx: number; endIdx: number } | null {
  let from = 0;
  for (;;) {
    const endIdx = text.indexOf(END_MARKER, from);
    if (endIdx === -1) return null;
    const startIdx = text.lastIndexOf(START_MARKER, endIdx);
    if (startIdx !== -1) return { startIdx, endIdx };
    from = endIdx + END_MARKER.length;
  }
}

export type RuleState = 'missing' | 'outdated' | 'current';

/** Where a rule file really is, given its path relative to the folder (`.claude/CLAUDE.md`): Claude Code and Codex move their folders with `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. */
export type ResolvePath = (relPath: string) => string;

/** For every rule file of `dir` (the project, or the home folder with `global`): is the managed rule there, and is it the one this package writes. */
export function ruleStatus(dir: string, global = false, resolve: ResolvePath = (relPath) => join(dir, relPath)): Array<{ name: string; relPath: string; state: RuleState }> {
  return getTargets(global).map((target) => {
    const base = { name: target.name, relPath: target.relPath };
    const fullPath = resolve(target.relPath);
    if (!existsSync(fullPath)) return { ...base, state: 'missing' as const };
    const current = readFileSync(fullPath, 'utf8');
    if (target.isStandalone) return { ...base, state: current.trim() === target.content.trim() ? ('current' as const) : ('outdated' as const) };
    const block = findBlock(current);
    if (!block) return { ...base, state: 'missing' as const };
    return { ...base, state: current.slice(block.startIdx, block.endIdx + END_MARKER.length) === target.content.trim() ? ('current' as const) : ('outdated' as const) };
  });
}

/** The rule files of `dir` that hold a Deciboard rule different from the one this package writes (an older one); a missing one is not listed: the person never installed the rule there. */
export function outdatedRuleFiles(dir: string): string[] {
  return ruleStatus(dir).filter((rule) => rule.state === 'outdated').map((rule) => rule.relPath);
}

/** Injects high-compliance decision rules idempotently into agent instruction files */
export function enableRules(options: { global?: boolean; targetDir?: string; /** Only these files (relative paths); every file when absent. */ only?: string[]; resolve?: ResolvePath } = {}): {
  targetDir: string;
  updated: string[];
  created: string[];
  /** Files that are, or sit under, a symbolic link of the project: not written. */
  skipped: string[];
} {
  const targetDir = options.targetDir ?? (options.global ? homedir() : process.cwd());
  const targets = getTargets(options.global).filter((target) => !options.only || options.only.includes(target.relPath));
  const updated: string[] = [];
  const created: string[] = [];
  const skipped: string[] = [];

  for (const t of targets) {
    const fullPath = resolverOf(options, targetDir)(t.relPath);
    if (!options.global && symlinkOnWay(targetDir, fullPath)) {
      skipped.push(t.relPath);
      continue;
    }
    mkdirSync(dirname(fullPath), { recursive: true });

    if (t.isStandalone) {
      const existed = existsSync(fullPath);
      writeFileSync(fullPath, `${t.content.trim()}\n`, 'utf8');
      if (existed) updated.push(t.relPath);
      else created.push(t.relPath);
      continue;
    }

    if (!existsSync(fullPath)) {
      writeFileSync(fullPath, `${t.content.trim()}\n`, 'utf8');
      created.push(t.relPath);
      continue;
    }

    const current = readFileSync(fullPath, 'utf8');
    const block = findBlock(current);

    if (block) {
      const { startIdx, endIdx } = block;
      // Idempotent replacement of existing managed block
      const before = current.slice(0, startIdx).trimEnd();
      const after = current.slice(endIdx + END_MARKER.length).trimStart();
      const next = [before, t.content.trim(), after].filter(Boolean).join('\n\n');
      writeFileSync(fullPath, `${next.trim()}\n`, 'utf8');
      updated.push(t.relPath);
    } else {
      // Append to existing file
      const next = `${current.trimEnd()}\n\n${t.content.trim()}\n`;
      writeFileSync(fullPath, next, 'utf8');
      updated.push(t.relPath);
    }
  }

  return { targetDir, updated, created, skipped };
}

/** Cleanly strips Deciboard decision rules and removes empty generated standalone files */
export function disableRules(options: { global?: boolean; targetDir?: string; resolve?: ResolvePath } = {}): {
  targetDir: string;
  removed: string[];
  skipped: string[];
} {
  const targetDir = options.targetDir ?? (options.global ? homedir() : process.cwd());
  const targets = getTargets(options.global);
  const removed: string[] = [];
  const skipped: string[] = [];

  for (const t of targets) {
    const fullPath = resolverOf(options, targetDir)(t.relPath);
    if (!options.global && symlinkOnWay(targetDir, fullPath)) {
      skipped.push(t.relPath);
      continue;
    }
    if (!existsSync(fullPath)) continue;

    if (t.isStandalone) {
      unlinkSync(fullPath);
      removed.push(t.relPath);
      continue;
    }

    const current = readFileSync(fullPath, 'utf8');
    const block = findBlock(current);

    if (block) {
      const { startIdx, endIdx } = block;
      const before = current.slice(0, startIdx).trimEnd();
      const after = current.slice(endIdx + END_MARKER.length).trimStart();
      const next = [before, after].filter(Boolean).join('\n\n').trim();

      if (next.length === 0) {
        unlinkSync(fullPath);
      } else {
        writeFileSync(fullPath, `${next}\n`, 'utf8');
      }
      removed.push(t.relPath);
    }
  }

  return { targetDir, removed, skipped };
}

/** Where a call reads and writes: the resolver it was given, the real user-level folders for `--global` with no target folder, or the target folder. */
const resolverOf = (options: { global?: boolean; targetDir?: string; resolve?: ResolvePath }, targetDir: string): ResolvePath =>
  options.resolve ?? (options.global && !options.targetDir ? resolveUserPath(userPathsFrom(process.env, homedir())) : (relPath) => join(targetDir, relPath));
