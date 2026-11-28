import { crossChecks } from './round-checks';
import { errorsOfIssue, type RoundError } from './round-errors';
import { pathText } from './round-path';
import { type Round, roundSchema } from './round-schema';

export type { RoundError } from './round-errors';

export type RoundResult = { ok: true; round: Round } | { ok: false; errors: RoundError[] };

const failure = (message: string, fix: string): RoundResult => ({ ok: false, errors: [{ path: '$', message, fix }] });

/**
 * Checks a round and says what to change. `json` is the parsed round, or its JSON text. It never throws. Every mistake is listed in
 * one run, the ones inside a field and the ones across items (a duplicate id, a conflict naming an answer that does not exist).
 */
export function validateRound(json: unknown): RoundResult {
  let raw = json;
  if (typeof json === 'string') {
    try {
      raw = JSON.parse(json);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return failure(
        `The text is not valid JSON: ${reason}`,
        'Fix the JSON syntax at the place the parser names (a missing comma, quote or bracket), then validate again.'
      );
    }
  }
  const parsed = roundSchema.safeParse(raw);
  if (parsed.success) {
    return { ok: true, round: parsed.data };
  }
  const errors = parsed.error.issues.flatMap((issue) => errorsOfIssue(issue, raw));
  // The schema runs its cross-item checks only when every field is well formed; here they run on the raw JSON as well, so one
  // run lists everything. A check the schema already reported is not listed twice.
  const known = new Set(errors.map((error) => `${error.path}|${error.message}`));
  for (const { path, message, fix } of crossChecks(raw)) {
    if (!known.has(`${pathText(path)}|${message}`)) {
      errors.push({ path: pathText(path), message, fix });
    }
  }
  return { ok: false, errors };
}
