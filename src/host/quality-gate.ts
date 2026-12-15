import { outdatedRuleFiles } from '../cli/enable';
import { fidelityOf } from '../core/fidelity'; // plan-exempt — a small part of issue 15. living-docs-exempt — docs/round-quality.md
import { type Finding, findingsText, lintRound } from '../core/round-lint';
import type { Round } from '../core/round-types';

export type QualityGate = {
  /** Set when a rule that is an error is broken: the whole text for the caller, every violation with its fix. No board is built. */
  refusal?: string;
  /** One line per warning; they never stop a round. */
  warnings: string[];
};

const warningLine = (f: Finding): string => `Warning: [${f.rule}] ${f.path}: ${f.message} Fix: ${f.fix}`;

/**
 * A round the board cannot show properly because it has no `--target`: a `ui` item (it names a selector of the page under review) or an
 * option that shows a page (`preview.url`, `preview.state`). Without a page the person would choose between things they cannot see, so
 * the agent draws a diagram instead of the real UI. One line, the `ui` case first; `undefined` when every page-dependent part has a page.
 */
export function noTargetWarning(round: Round, target: string | null | undefined): string | undefined {
  if (target && target.trim().length > 0) return undefined;
  const ui = round.items.find((item) => item.kind === 'ui' && item.target && item.target !== 'none' && fidelityOf(round, item) !== 'sketch');
  if (ui) {
    return `Warning: [no-target] items[${round.items.indexOf(ui)}]: item ${ui.id} is a ui decision about "${ui.target}" on a page, but there is no --target, so the board has no real page to show it on. Fix: run with --target <address of the running app> (start its dev server if it is not running), and keep each option's "ops" on selectors that exist in the app's source.`;
  }
  for (const item of round.items) {
    const option = fidelityOf(round, item) === 'sketch' ? undefined : item.options.find((entry) => entry.preview?.url || entry.preview?.state);
    if (option) {
      return `Warning: [no-target] items[${round.items.indexOf(item)}]: item ${item.id}, option "${option.value}" shows a page (preview.url or preview.state), but there is no --target, so the board has no page to show it on. Fix: give the address of the page with --target <url>, or take the preview out of the round.`;
    }
  }
  return undefined;
}

/**
 * `rulesDir` is the project folder whose rule files are checked: a managed rule older than the one this package writes is a warning,
 * because an agent that follows the old text does not know what the newer rule asks. Absent: not checked (a test, a library caller).
 */
export function qualityGate(round: Round, target?: string | null, rulesDir?: string): QualityGate {
  const findings = lintRound(round);
  const errors = findings.filter((finding) => finding.severity === 'error');
  const missing = noTargetWarning(round, target);
  const outdated = rulesDir ? outdatedRuleFiles(rulesDir) : [];
  return {
    refusal:
      errors.length > 0
        ? `Round "${round.id}" breaks quality rules that are errors:\n${findingsText(errors)}\nFix these and run it again.`
        : undefined,
    warnings: [
      ...findings.filter((finding) => finding.severity === 'warning').map(warningLine),
      ...(missing ? [missing] : []),
      ...(outdated.length > 0
        ? [`Warning: [rules-outdated] ${outdated.join(', ')} hold an older Deciboard rule than this package, so an agent may miss what the newer rule asks. Fix: run \`npx deciboard enable\` in this project (it replaces only the managed block).`]
        : [])
    ]
  };
}
