import type { Round } from '../../core/round-types';

/** `project · branch · agent`, only what the round says; the repo stands in for a missing project. `null` when there is nothing to show. */
export function metaLine(meta: Round['meta']): string | null {
  if (!meta) return null;
  const parts = [meta.project ?? meta.repo, meta.branch, meta.agent].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(' · ') : null;
}
