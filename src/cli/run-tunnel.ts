// plan: projects/deciboard/plans/tunnel-setup (P3). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { foregroundArgs, startTunnel, stopTunnel, tunnelState } from '../tunnel/tunnel-run';
import { setupTunnel, type StepState, type TunnelReport } from '../tunnel/tunnel-setup';

import type { Io, Result } from './io';
import type { TunnelParsed } from './tunnel-args';

type Args = Exclude<TunnelParsed, { kind: 'error' }>;
const MARK: Record<StepState, string> = { done: '✓', 'needs-human': '!', 'needs-input': '?', failed: '✗' };

/** Exit code 7: nothing is wrong, a person has to do something and then run the same command again. */
export const NEEDS_YOU = 7;

const text = (report: TunnelReport): string =>
  [
    ...report.steps.flatMap((step) => [`${MARK[step.state]} ${step.title}: ${step.detail}`, ...(step.command && step.state !== 'done' ? [`    run: ${step.command}`] : [])]),
    '',
    report.next,
    ...(report.runCommand ? [`Then: ${report.runCommand}`] : []),
    ''
  ].join('\n');

/** `deciboard tunnel setup | status | start | stop | run`: a Cloudflare named tunnel from the board's port to an address of the person's domain. */
export async function runTunnel(args: Args, io: Io): Promise<Result> {
  if (!io.tunnel) {
    io.err('There is no tunnel support here.\n');
    return { code: 1 };
  }
  const { machine, proc } = io.tunnel;
  if (args.action === 'setup') {
    const report = await setupTunnel(machine, { hostname: args.hostname, name: args.name, port: args.port, login: args.login });
    io.out(args.json ? `${JSON.stringify(report, null, 2)}\n` : text(report));
    const last = report.steps.at(-1);
    return { code: report.ready ? 0 : last?.state === 'failed' ? 1 : NEEDS_YOU };
  }
  if (args.action === 'status') {
    const state = tunnelState(machine, proc);
    io.out(
      args.json
        ? `${JSON.stringify(state, null, 2)}\n`
        : `${state.configured ? `Set up for https://${state.hostname ?? '?'} (port ${state.port ?? '?'}).` : 'Not set up: deciboard tunnel setup --hostname <address>'}\n${state.running ? `Runs in the background (pid ${state.pid}); log ${state.log}.` : 'Does not run.'}\n`
    );
    return { code: 0 };
  }
  if (args.action === 'start') {
    const started = startTunnel(machine, proc);
    (started.ok ? io.out : io.err)(`${started.say}\n`);
    return { code: started.ok ? 0 : 1 };
  }
  if (args.action === 'stop') {
    const stopped = stopTunnel(machine, proc);
    (stopped.ok ? io.out : io.err)(`${stopped.say}\n`);
    return { code: stopped.ok ? 0 : 1 };
  }
  const state = tunnelState(machine, proc);
  if (!state.configured || !state.name) {
    io.err('The tunnel is not set up: run `deciboard tunnel setup --hostname <address>` first.\n');
    return { code: 1 };
  }
  return { code: await proc.foreground(foregroundArgs(machine, state.name)) };
}
