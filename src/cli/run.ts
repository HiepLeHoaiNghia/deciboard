// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { startShared } from './share-start';
import { runDoctor } from './doctor';
import { savedTunnel } from '../tunnel/tunnel-setup';
import { roundJsonSchema } from '../core/round-json-schema';
import { probeFields } from '../host/probe';
import { noTargetWarning } from '../host/quality-gate';
import { loadRound, RoundRefused } from '../host/round-file';
import { startHost } from '../host/server';
import { waitForOutcome } from '../host/wait-answers';
import { parseArgs, USAGE } from './args';
import { ask } from './ask';
import { disableRules, enableRules } from './enable';
import { exampleJson } from './example';
import { type Io, refused, type Result } from './io';
import { mcpLauncher, mcpRegistrationText } from './mcp-register';
import { runSetup } from './setup';
import { guardAnswered, pendingRevisionText, refusalText, statesWarning } from '../host/answered-guard'; // plan-exempt — a small part of issue 15
import { runAdmin } from './run-admin';
import { runExport } from './run-export';
import { runHistory } from './run-history';
import { runReceive } from './run-receive';
import { runShoot } from './run-shoot'; // plan-exempt — issue 39. living-docs-exempt — docs/page-device.md
import { runShare } from './run-share';
import { runShareLink } from './run-share-link';
import { runTunnel } from './run-tunnel';
import { runSkill } from './run-skill';
import { runValidate } from './validate-run';
import { VERSION } from './version';

export async function run(argv: string[], io: Io): Promise<Result> {
  const args = parseArgs(argv);
  if (args.kind === 'help') {
    io.out(`${USAGE}\n`);
    return { code: 0 };
  }
  if (args.kind === 'version') {
    io.out(`${VERSION}\n`);
    return { code: 0 };
  }
  if (args.kind === 'error') {
    io.err(`${args.message}\n`);
    return { code: 2 };
  }
  if (args.kind === 'schema') {
    io.out(`${JSON.stringify(roundJsonSchema(), null, 2)}\n`);
    return { code: 0 };
  }
  if (args.kind === 'example') {
    io.out(`${exampleJson(args.starter)}\n`);
    return { code: 0 };
  }
  if (args.kind === 'setup') {
    return runSetup(args, io);
  }
  if (args.kind === 'enable') {
    const res = enableRules({ global: args.global });
    io.out(`Enabled Deciboard rules in ${res.targetDir}:\n`);
    res.created.forEach((f) => io.out(`  + created ${f}\n`));
    res.updated.forEach((f) => io.out(`  ~ updated ${f}\n`));
    res.skipped.forEach((f) => io.err(`  ! ${f} is, or sits under, a symbolic link in this folder: left alone\n`));
    io.out(`${mcpRegistrationText(mcpLauncher(io.commandDir))}\n`);
    return { code: res.skipped.length > 0 ? 1 : 0 };
  }
  if (args.kind === 'disable') {
    const res = disableRules({ global: args.global });
    io.out(`Disabled Deciboard rules in ${res.targetDir}:\n`);
    res.removed.forEach((f) => io.out(`  - removed ${f}\n`));
    res.skipped.forEach((f) => io.err(`  ! ${f} is, or sits under, a symbolic link in this folder: left alone\n`));
    return { code: res.skipped.length > 0 ? 1 : 0 };
  }
  if (args.kind === 'hub' || args.kind === 'ps' || args.kind === 'stop') {
    return runAdmin(args, io);
  }
  if (args.kind === 'history' || args.kind === 'history-show' || args.kind === 'history-purge') {
    return runHistory(args, io);
  }
  if (args.kind === 'shoot') {
    return runShoot(args, io);
  }
  if (args.kind === 'export') {
    return runExport(args, io);
  }
  if (args.kind === 'share') {
    return runShare(args, io);
  }
  if (args.kind === 'receive') {
    return runReceive(args, io);
  }
  if (args.kind === 'share-link' || args.kind === 'share-list' || args.kind === 'share-revoke') {
    return runShareLink(args, io);
  }
  if (args.kind === 'doctor') {
    return runDoctor(args, io);
  }
  if (args.kind === 'tunnel') {
    return runTunnel(args, io);
  }
  if (args.kind === 'skill') {
    return runSkill(args, io);
  }
  if (args.kind === 'ask') {
    return ask(args, io);
  }

  try {
    if (args.kind === 'validate') {
      return await runValidate(args, io);
    }
    if (!args.target) {
      const missing = noTargetWarning(await loadRound(args.round), args.target);
      if (missing) io.err(`${missing}\n`);
    }
    let keptAs: string | undefined;
    if (args.wait) {
      const waitRound = await loadRound(args.round);
      const guard = await guardAnswered(args.round, waitRound, { reuse: args.reuse, fresh: args.fresh });
      if (guard.action === 'invalid') {
        io.err(`${guard.message}\n`);
        return { code: 2 };
      }
      if (guard.action === 'refuse') {
        io.err(`${refusalText('open', guard.answersPath)}\n`);
        return { code: 4 };
      }
      if (guard.action === 'pending-revision') {
        io.err(`${pendingRevisionText(guard.answersPath, guard.items)}\n`);
        return { code: 4 };
      }
      if (guard.action === 'reuse') {
        const warning = statesWarning(guard.states); // living-docs-exempt — docs/stale-answers.md
        if (warning) io.err(`Warning: ${warning}\n`);
        const reused = { status: 'answered', reused: true, url: null, roundId: waitRound.id, title: waitRound.title, decisions: guard.answers, answerStates: guard.states, ...(warning ? { warning } : {}) };
        io.out(`${JSON.stringify(reused, null, 2)}\n`);
        return { code: 0 };
      }
      keptAs = guard.keptAs;
    }
    const shared = args.share ? await startShared(args.share, args.port, io) : undefined;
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
      port: shared?.port ?? args.port,
      inject: args.inject,
      watch: args.watch,
      assets: io.assets,
      registry: io.registry,
      history: io.history,
      shares: io.shares,
      shareHint: io.tunnel ? savedTunnel(io.tunnel.machine) : undefined
    });
    const hubUrl = io.registry?.hubUrl();
    const shareLink = shared ? shared.link(await loadRound(args.round)) : undefined;
    io.out(
      [
        `Review board for the round "${host.title}"`,
        `  Board:   ${host.url}`,
        ...(host.publicUrl ? [`  Public:  ${host.publicUrl}`] : []),
        ...(shareLink ? [`  Share:   ${shareLink}  (view only, 7 days; made by --share with ${shared?.label})`] : []),
        ...(host.publicFrameUrl && host.proxyUrl ? [`  Proxy:   ${host.proxyUrl}`, `  Public frame: ${host.publicFrameUrl}`] : []),
        ...(hubUrl ? [`  Hub:     ${hubUrl}`] : []),
        ...(args.target
          ? [
              `  Page:    ${args.target} (${args.inject ? (host.publicUrl && !host.publicFrameUrl ? 'proxied on the board address (single-origin), page script injected' : 'proxied under the board address, page script injected') : 'framed as it is'})`
            ]
          : []),
        `  Answers: ${host.answersPath} (written at every change as a draft; status "answered" after every item is answered and the person presses Submit)`,
        ...(args.watch
          ? [
              `  Watch:   ${args.target} is checked once a second; when it changes only the frame reloads (scroll and answers stay)`
            ]
          : []),
        args.wait ? 'Waiting for the answers (Ctrl+C to stop).\n' : 'Press Ctrl+C to stop.\n'
      ].join('\n')
    );
    host.notes.forEach((note) => io.err(`Warning: ${note}\n`));
    if (args.open) {
      io.openBrowser(host.url);
    }
    if (args.wait) {
      const round = await loadRound(args.round);
      const outcome = await waitForOutcome({ answersPath: host.answersPath, round });
      const extra = outcome.status === 'revision-requested' ? { feedback: outcome.feedback } : {};
      // The result goes out before the board is closed (as `ask` does): a close that does not return must not hide the answer. living-docs-exempt — issue #43
      io.out(
        `${JSON.stringify({ status: outcome.status, url: host.url, roundId: round.id, title: round.title, decisions: outcome.answers, ...extra, ...probeFields(host.probe()), ...(keptAs ? { keptAs } : {}) }, null, 2)}\n`
      );
      await host.close();
      shared?.stop();
      return { code: outcome.status === 'revision-requested' ? 6 : 0 };
    }
    return { code: 0, host };
  } catch (error) {
    if (error instanceof RoundRefused) {
      return refused(io, error);
    }
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}
