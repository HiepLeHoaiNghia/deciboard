import { basename } from 'node:path';

import { ago } from './hub-page';
import { type BoardView, type Registry, STALE_WAITING_MS } from './registry';

export interface AdminDeps {
  registry: Registry;
  /** Asks the board listening on `port` who it is (`GET /__rb/identity`); undefined when nothing answers or it answers badly. */
  probe: (port: number) => Promise<string | undefined>;
  kill: (pid: number, signal: 'SIGTERM') => void;
  alive: (pid: number) => boolean;
}

export type StopResult = { ok: true; note: string } | { ok: false; reason: string };

/**
 * Stops one board. A process id is signalled only if the id is in the registry, the process lives, and the port the board recorded answers
 * with that same id: a process id that was reused by something else never matches, so an unrelated process is never signalled.
 */
export async function stopBoard(id: string, deps: AdminDeps, now = Date.now()): Promise<StopResult> {
  const view = deps.registry.list({ now, alive: deps.alive }).find((candidate) => candidate.id === id);
  if (!view) return { ok: false, reason: `${id} is not in the registry; only boards started by deciboard can be stopped. See: deciboard ps` };
  if (view.status === 'stopped') {
    deps.registry.unregister(id);
    return { ok: true, note: `${id} was already stopped; removed from the registry` };
  }
  const answered = await deps.probe(view.port);
  if (answered !== id) {
    return {
      ok: false,
      reason: `port ${view.port} does not answer as ${id} (${answered === undefined ? 'no answer' : `it says ${answered}`}), so process ${view.pid} is not the board and was not signalled`
    };
  }
  deps.kill(view.pid, 'SIGTERM');
  return { ok: true, note: `${id}: sent SIGTERM to process ${view.pid}` };
}

export interface StaleResult {
  stopped: string[];
  removed: string[];
  refused: { id: string; reason: string }[];
}

/** Stops every stale board that is alive and clears the files of the boards that are gone. */
export async function stopStale(deps: AdminDeps, options: { now?: number; olderThanMs?: number } = {}): Promise<StaleResult> {
  const now = options.now ?? Date.now();
  const result: StaleResult = { stopped: [], removed: [], refused: [] };
  for (const view of deps.registry.list({ now, staleAfterMs: options.olderThanMs ?? STALE_WAITING_MS, alive: deps.alive })) {
    if (view.status === 'stopped') {
      deps.registry.unregister(view.id);
      result.removed.push(view.id);
    } else if (view.stale) {
      const stopped = await stopBoard(view.id, deps, now);
      if (stopped.ok) result.stopped.push(view.id);
      else result.refused.push({ id: view.id, reason: stopped.reason });
    }
  }
  return result;
}

/** One line per board: id, project, status, age, mark, title. */
export function formatPs(views: BoardView[], now: number): string {
  if (views.length === 0) return 'No boards are running.\n';
  const rows = views.map((view) => [view.id, basename(view.project) || view.project, view.status, ago(now - view.startedAt), view.stale ? 'stale' : '', view.title]);
  const widths = [0, 1, 2, 3, 4].map((column) => Math.max(...rows.map((row) => row[column].length), ['ID', 'PROJECT', 'STATUS', 'AGE', 'MARK'][column].length));
  const line = (cells: string[]) => `${cells.slice(0, 5).map((cell, column) => cell.padEnd(widths[column])).join('  ')}  ${cells[5]}`.trimEnd();
  return `${[line(['ID', 'PROJECT', 'STATUS', 'AGE', 'MARK', 'TITLE']), ...rows.map(line)].join('\n')}\n`;
}
