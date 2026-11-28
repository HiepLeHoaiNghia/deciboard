import { PROMOTED_RULES } from '../core/lint-promoted';
import { findingsText, lintRound, RULES } from '../core/round-lint';
import { loadRound } from '../host/round-file';
import type { Io, Result } from './io';
import type { ValidateParsed } from './validate-args';

type ValidateArgs = Extract<ValidateParsed, { kind: 'validate' }>;

/** Throws `RoundRefused` when the round fails the schema; the caller prints that as it always did. */
export async function runValidate(args: ValidateArgs, io: Io): Promise<Result> {
  if (args.listRules) {
    const lines = RULES.map((rule) => `${rule.id.padEnd(24)}${PROMOTED_RULES.includes(rule.id) ? 'error  ' : 'warning'}  ${rule.describe}`);
    io.out(`${lines.join('\n')}\n`);
    return { code: 0 };
  }
  const round = await loadRound(args.round);
  io.out(`${args.round}: round ${round.id} is valid (${round.items.length} items in ${round.groups.length} groups).\n`);
  const findings = lintRound(round);
  if (findings.length > 0) {
    io.out(`\n${findingsText(findings)}\n`);
  }
  const failing = findings.some((finding) => finding.severity === 'error') || (args.strict && findings.length > 0);
  return { code: failing ? 1 : 0 };
}
