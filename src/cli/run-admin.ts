import { type AdminDeps, formatPs, stopBoard, stopStale } from '../registry/admin';
import { startHub } from '../registry/hub';
import { desktopNotifier } from '../registry/notify';
import { defaultRegistry, pidAlive } from '../registry/registry';
import type { AdminParsed } from './admin-args';
import type { Io, Result } from './io';

/** Asks the board on `port` who it is. Nothing answering, a slow answer or a strange one all mean "not known". */
async function probeIdentity(port: number): Promise<string | undefined> {
  try {
    const reply = await fetch(`http://127.0.0.1:${port}/__rb/identity`, { signal: AbortSignal.timeout(1_500) });
    if (!reply.ok) return undefined;
    const body = (await reply.json()) as { id?: unknown };
    return typeof body.id === 'string' ? body.id : undefined;
  } catch {
    return undefined;
  }
}

export async function runAdmin(args: Exclude<AdminParsed, { kind: 'error' }>, io: Io): Promise<Result> {
  const registry = io.registry ?? defaultRegistry();
  const deps: AdminDeps = { registry, probe: probeIdentity, kill: (pid, signal) => void process.kill(pid, signal), alive: pidAlive, ...io.admin };

  if (args.kind === 'ps') {
    io.out(formatPs(registry.list({ alive: deps.alive }), Date.now()));
    return { code: 0 };
  }

  if (args.kind === 'stop') {
    if (!args.stale) {
      const stopped = await stopBoard(args.id as string, deps);
      io[stopped.ok ? 'out' : 'err'](`${stopped.ok ? stopped.note : stopped.reason}\n`);
      return { code: stopped.ok ? 0 : 1 };
    }
    const result = await stopStale(deps, { olderThanMs: args.olderThanMs });
    io.out(`Stopped: ${result.stopped.join(', ') || 'none'}\nRemoved (already gone): ${result.removed.join(', ') || 'none'}\n`);
    result.refused.forEach((item) => io.err(`Refused ${item.id}: ${item.reason}\n`));
    return { code: result.refused.length > 0 ? 1 : 0 };
  }

  try {
    const hub = await startHub({ registry, port: args.port, notify: args.notify ? desktopNotifier() : undefined });
    io.out(`Hub: ${hub.url}\nIt lists every running board by project. Each board keeps its own address. Press Ctrl+C to stop.\n`);
    if (args.open) io.openBrowser(hub.url);
    return { code: 0, keepAlive: hub };
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}
