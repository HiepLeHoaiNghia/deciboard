import type { IncomingMessage, ServerResponse } from 'node:http';

import { z } from 'zod';

import type { ProbeReport } from '../core/probe';

import { json, readBody } from './http-util';

const text = z.string().max(500);
const reportSchema = z.object({
  checked: z.number().int().min(0).max(10_000),
  unmatched: z
    .array(z.object({ item: text, selector: text, kind: z.enum(['target', 'op', 'step']), option: text.optional() })) // plan-exempt — a small part of issue 15. living-docs-exempt — docs/item-steps.md
    .max(500),
  multiple: z.array(z.object({ item: text, option: text, selector: text, matched: z.number().int().min(2).max(100_000) })).max(500).default([]) // plan-exempt — a small part of issue 15. living-docs-exempt — README and skill
});

/** What a host answers when asked which selectors of the round found nothing on the page: `null` while the board has said nothing.*/
export type HostProbe = () => ProbeReport | null;

/**
 * The two fields a result carries when the board said anything about the selectors: `selectorsChecked`, and `unmatched`, the selectors of
 * the round that found no element on the page (an empty list says every selector matched). Nothing when the board said nothing.
 */
export const probeFields = (report: ProbeReport | null) =>
  report ? { selectorsChecked: report.checked, unmatched: report.unmatched, ...(report.multiple.length > 0 ? { multiple: report.multiple } : {}) } : {};

/**
 * What the board last said about the selectors of the round on the page under review (`POST /__rb/probe`). `get()` is `null` until the
 * board has said anything: the page may never have loaded in it (no `--target`, `--no-inject`, a diagram on the stage). The last report
 * wins, because the board asks again after a moment for a page that draws its elements late.
 */
export function createProbe() {
  let latest: ProbeReport | null = null;
  return {
    get: (): ProbeReport | null => latest,
    accept: async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
      if (!/^application\/json/i.test(req.headers['content-type'] ?? '')) {
        return json(res, 415, { error: 'Send the probe report as application/json.' });
      }
      let parsed: ProbeReport;
      try {
        parsed = reportSchema.parse(JSON.parse(await readBody(req)));
      } catch (error) {
        return json(res, error instanceof Error && error.message === 'too large' ? 413 : 400, {
          error: 'The body must be {"checked": number, "unmatched": [{"item", "selector", "kind", "option"?}]}.'
        });
      }
      latest = parsed;
      json(res, 200, { ok: true });
    }
  };
}
