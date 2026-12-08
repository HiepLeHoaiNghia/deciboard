// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in P7.
import { basename, resolve } from 'node:path';

import type { Round } from '../core/round-types';

type Parts = {
  round: Round;
  target: URL | null;
  inject: boolean;
  singleOrigin: boolean;
  /** The path, query and hash of the target: what the frame shows on the board's own origin. */
  targetSuffix: string;
  roundPath: string;
  answersPath: string;
  scriptReady: boolean;
  watch: boolean;
  share: { available: boolean; reason: string } | undefined;
};

/** What `GET /__rb/config` tells the board about how it is served. The host may still set `frame` when it starts the proxy. */
export function boardConfig({ round, target, inject, singleOrigin, targetSuffix, roundPath, answersPath, scriptReady, watch, share }: Parts) {
  return {
    round: round.id,
    title: round.title,
    mode: target ? (inject ? 'inject' : 'frame') : 'standalone',
    frame: target ? (!inject ? target.href : singleOrigin ? targetSuffix : '') : '',
    target: target ? target.href : '',
    answersFile: basename(answersPath),
    roundPath: resolve(roundPath),
    answersPath: resolve(answersPath),
    pageScript: target ? inject && scriptReady : false,
    watch,
    share
  };
}
