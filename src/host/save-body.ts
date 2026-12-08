import { z } from 'zod';

/** What the board POSTs to `/__rb/answers`: the answers, and optionally the requests to revise an item, the revised marks and the changed marks it still shows. */
export const bodySchema = z.object({
  answers: z.record(
    z.string(),
    z.object({ answer: z.string(), note: z.string().optional(), timestamp: z.string().optional() })
  ),
  feedback: z.unknown().optional(),
  revised: z.unknown().optional(),
  changed: z.unknown().optional(),
  /** The person pressed Submit with this save. Honoured only when the round is complete; a save without it never submits. */
  submit: z.boolean().optional(),
  /** The person pressed "Undo send": honoured only for a round whose change requests were sent; it opens the round again, the requests kept as drafts. */
  unsend: z.boolean().optional()
});
