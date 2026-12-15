// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { startShared } from './share-start';
import { savedTunnel } from '../tunnel/tunnel-setup';
import { tmpdir } from 'node:os';

import { guardAnswered, pendingRevisionText, statesWarning } from '../host/answered-guard'; // plan-exempt — a small part of issue 15
import { probeFields } from '../host/probe';
import { qualityGate } from '../host/quality-gate';
import { answersPathOf, readAnswersFile } from '../host/answers-io';
import { loadRound, RoundRefused } from '../host/round-file';
import { startHost } from '../host/server';
import { waitForOutcome } from '../host/wait-answers';
import type { Parsed } from './args';
import { acquireAskLock } from './ask-lock';
import { type Interrupt, type Io, refused, type Result } from './io';

const HOUR_MS = 60 * 60 * 1000;

type AskArgs = Extract<Parsed, { kind: 'ask' }>;

/**
 * Puts a round on a board and blocks until every item is answered. stdout gets one JSON document at the end; everything else
 * (the board address first) goes to stderr. Exit codes: 0 answered, 1 round refused, 3 timeout, 4 already answered,
 * 5 another ask is waiting on this round, 130/143 SIGINT/SIGTERM.
 */
export async function ask(args: AskArgs, io: Io): Promise<Result> {
  // A signal before the wait starts only marks the stop; the wait then ends at once with the signal's code.
  const stop: { reason?: 'timeout' | Interrupt } = {};
  const controller = new AbortController();
  const end = (reason: 'timeout' | Interrupt) => {
    stop.reason ??= reason;
    controller.abort();
  };
  const unhook = io.interrupt?.(end);
  let timer: NodeJS.Timeout | undefined;
  try {
    const round = await loadRound(args.round);
    const quality = qualityGate(round, args.target, io.rulesDir);
    if (quality.refusal) {
      io.err(`${quality.refusal}\n`);
      return { code: 1 };
    }
    quality.warnings.forEach((line) => io.err(`${line}\n`));
    const answersPath = answersPathOf(args.round);
    const report = (status: 'answered' | 'timeout' | 'revision-requested', decisions: unknown[], more: Record<string, unknown>) =>
      `${JSON.stringify(
        { status, ...more, roundId: round.id, title: round.title, decisions, answered: decisions.length, total: round.items.length },
        null,
        2
      )}\n`;

    const attempt = acquireAskLock(args.round, {
      dir: io.lockDir ?? tmpdir(),
      ttlMs: args.timeoutMs === 0 ? Number.POSITIVE_INFINITY : args.timeoutMs + HOUR_MS
    });
    if (!attempt.held) {
      io.err(
        `Another ask (process ${attempt.pid}) is already waiting on ${args.round}.\n` +
          `Wait for it, or if that process is gone delete ${attempt.lockPath} and run this again.\n`
      );
      return { code: 5 };
    }
    try {
      const guard = await guardAnswered(args.round, round, { reuse: args.reuse, fresh: args.fresh });
      if (guard.action === 'invalid') {
        io.err(`${guard.message}\n`);
        return { code: 2 };
      }
      if (guard.action === 'reuse') {
        const warning = statesWarning(guard.states); // living-docs-exempt — docs/stale-answers.md
        if (warning) io.err(`Warning: ${warning}\n`);
        io.out(report('answered', guard.answers, { url: null, reused: true, answerStates: guard.states, ...(warning ? { warning } : {}) }));
        return { code: 0 };
      }
      if (guard.action === 'refuse') {
        io.err(
          `${args.round} is already answered (${answersPath}); returning those decisions as new ones would be wrong.\n` +
            'Run it again with --reuse to get the old decisions, or with --fresh to keep the old file and ask again.\n'
        );
        return { code: 4 };
      }
      if (guard.action === 'pending-revision') {
        io.err(`${pendingRevisionText(guard.answersPath, guard.items)}\n`);
        return { code: 4 };
      }
      const keptAs = guard.keptAs;

      const shared = args.share ? await startShared(args.share, 0, io) : undefined;
      if (shared && 'problem' in shared) {
        io.err(`${shared.problem}\n`);
        return { code: 1 };
      }
      const host = await startHost({
        roundPath: args.round,
        target: args.target,
        targetHeaders: args.targetHeaders,
        injectCookies: args.injectCookies,
        publicUrl: shared?.publicUrl ?? args.publicUrl,
        publicFrameUrl: args.publicFrameUrl,
        port: shared?.port ?? 0,
        inject: args.inject,
        watch: false,
        assets: io.assets,
        registry: io.registry,
        history: io.history,
        shares: io.shares,
        shareHint: io.tunnel ? savedTunnel(io.tunnel.machine) : undefined
      });
      try {
        const hubUrl = io.registry?.hubUrl();
        const shareLink = shared ? shared.link(round) : undefined;
        io.err(
          [
            `Board: ${host.url}`,
            ...(host.publicUrl ? [`Public: ${host.publicUrl}`] : []),
            ...(shareLink ? [`Share: ${shareLink}`] : []),
            ...(host.publicFrameUrl && host.proxyUrl ? [`Proxy: ${host.proxyUrl}`, `Public frame: ${host.publicFrameUrl}`] : []),
            ...(hubUrl ? [`Hub: ${hubUrl}`] : []),
            ...(args.target ? [`Page: ${args.target}`] : []),
            `Answers: ${host.answersPath}`,
            `Waiting for the answers to "${host.title}" (Ctrl+C to stop).`,
            ''
          ].join('\n')
        );
        if (keptAs) {
          io.err(`Kept the old answers as ${keptAs}\n`);
        }
        host.notes.forEach((note) => io.err(`Warning: ${note}\n`));
        if (args.open) {
          try {
            io.openBrowser(host.url);
          } catch (error) {
            io.err(`Warning: no browser opened (${error instanceof Error ? error.message : String(error)}); open ${host.url} yourself.\n`);
          }
        }
        if (args.timeoutMs > 0) {
          timer = setTimeout(() => end('timeout'), args.timeoutMs);
        }
        try {
          const outcome = await waitForOutcome({ answersPath: host.answersPath, round, signal: controller.signal });
          if (outcome.status === 'revision-requested') {
            io.out(report('revision-requested', outcome.answers, { url: host.url, feedback: outcome.feedback, ...probeFields(host.probe()) }));
            return { code: 6 };
          }
          io.out(report('answered', outcome.answers, { url: host.url, ...probeFields(host.probe()) }));
          return { code: 0 };
        } catch (error) {
          if (stop.reason === undefined) {
            throw error;
          }
          if (stop.reason === 'timeout') {
            const partial = await readAnswersFile(host.answersPath, round);
            io.out(report('timeout', partial.answers, { url: host.url, ...probeFields(host.probe()) }));
            return { code: 3 };
          }
          return { code: stop.reason === 'SIGINT' ? 130 : 143 };
        }
      } finally {
        await host.close();
        shared?.stop();
      }
    } finally {
      attempt.lock.release();
    }
  } catch (error) {
    if (error instanceof RoundRefused) {
      return refused(io, error);
    }
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  } finally {
    clearTimeout(timer);
    unhook?.();
  }
}
