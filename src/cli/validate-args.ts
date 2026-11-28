export const VALIDATE_USAGE = 'Usage: deciboard validate <round.json> [--strict]   or   deciboard validate --list-rules';

export type ValidateParsed =
  | { kind: 'validate'; listRules: true; strict: boolean; round?: string }
  | { kind: 'validate'; listRules: false; strict: boolean; round: string }
  | { kind: 'error'; message: string };

const error = (message: string): ValidateParsed => ({ kind: 'error', message: `${message}\n${VALIDATE_USAGE}` });

export function parseValidate(args: string[]): ValidateParsed {
  const rounds = args.filter((arg) => !arg.startsWith('-'));
  const flags = args.filter((arg) => arg.startsWith('-'));
  const unknown = flags.find((flag) => flag !== '--strict' && flag !== '--list-rules');
  if (unknown) return error(`Unknown option ${unknown}.`);
  if (rounds.length > 1) return error('validate takes one round file.');
  const strict = flags.includes('--strict');
  if (flags.includes('--list-rules')) {
    return { kind: 'validate', listRules: true, strict, round: rounds[0] };
  }
  if (rounds.length === 0) return error('validate takes one round file.');
  return { kind: 'validate', listRules: false, strict, round: rounds[0] };
}
