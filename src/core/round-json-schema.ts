import { z } from 'zod';

import { roundSchema } from './round-schema';

/**
 * The JSON Schema (draft-07) of a round file, as an author writes it: `conflicts` may be left out. For an editor (`"$schema"` in the
 * file) and for an agent that writes a round. It lists what the structure allows; the checks across items (unique ids, known
 * groups, conflicts that name real answers) are in `validateRound`, not here.
 */
export function roundJsonSchema(): Record<string, unknown> {
  return { title: 'Review board round', ...z.toJSONSchema(roundSchema, { target: 'draft-7', io: 'input' }) };
}
