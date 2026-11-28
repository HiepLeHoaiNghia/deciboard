import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';

import type { BuiltCommand } from './adapters';
import type { AgentEvent } from './types';

const run = promisify(execFile);

const quote = (path: string): string => path.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export interface ProfileOptions {
  /** Folders whose contents and listing are refused but which can still be walked through: the base that holds a run's own folder. */
  hide?: string[];
  /** Folders allowed again after the denials (the last matching rule wins), so a folder inside a hidden one stays usable. */
  allowed?: string[];
}

/**
 * A macOS sandbox profile: everything is allowed except reading or writing the listed folders (and what is under them).
 * A hidden folder keeps its metadata readable, because node and npm look at every parent of the working folder and fail without it.
 */
export function denyProfile(paths: string[], options: ProfileOptions = {}): string {
  const { hide = [], allowed = [] } = options;
  const relative = [...paths, ...hide, ...allowed].find((path) => !isAbsolute(path));
  if (relative !== undefined) throw new Error(`Containment paths must be absolute: ${relative}`);
  return [
    '(version 1)',
    '(allow default)',
    ...paths.map((path) => `(deny file-read* file-write* (subpath "${quote(path)}"))`),
    ...hide.map((path) => `(deny file-read-data file-write* (subpath "${quote(path)}"))`),
    ...allowed.flatMap((path) => [
      `(allow file-read* file-write* (subpath "${quote(path)}"))`,
      `(allow file-read-data file-write* (subpath "${quote(path)}"))`
    ])
  ].join('\n');
}

/** The same command, run under `sandbox-exec` with `profile`. */
export function wrapCommand(built: BuiltCommand, profile: string): BuiltCommand {
  return { command: 'sandbox-exec', args: ['-p', profile, built.command, ...built.args], env: built.env };
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Every path the agent reached (through a tool call or inside a shell command) that lies in a forbidden folder.
 * A folder that only shares a prefix (`/a/deciboard-other` against `/a/deciboard`) and paths inside the sandbox are not leaks;
 * the sandbox may be given under several spellings (`/var/...` and its real `/private/var/...`). A path is reported once.
 */
export function findLeaks(events: AgentEvent[], forbidden: string[], sandbox: string | string[]): string[] {
  const mine = Array.isArray(sandbox) ? sandbox : [sandbox];
  const inside = (path: string): boolean => mine.some((folder) => path === folder || path.startsWith(`${folder}/`));
  const texts = events.flatMap((event) => (event.kind === 'command' ? [event.command] : event.kind === 'tool' && event.path ? [event.path] : []));
  const found = texts.flatMap((text) =>
    forbidden.flatMap((folder) =>
      [...text.matchAll(new RegExp(`(?<![\\w.~-])${escapeRegExp(folder)}(?=$|[/\\s'"\`:;)])[^\\s'"\`]*`, 'g'))]
        .map((match) => match[0])
        .filter((path) => !inside(path))
    )
  );
  return [...new Set(found)];
}

export interface Verdict {
  valid: boolean;
  attempts: number;
  reason?: string;
}

/** With containment an outside read is only an attempt (the system refused it); without it, it contaminates the run. */
export function containmentVerdict(attempts: string[], contained: boolean): Verdict {
  if (attempts.length === 0 || contained) return { valid: true, attempts: attempts.length };
  return { valid: false, attempts: attempts.length, reason: `the agent read outside its folder (${attempts[0]}) and nothing stopped it` };
}

export type Probe = { ok: true } | { ok: false; reason: string };

/** Reads `target` under `profile`: containment works only if the system refuses. Run before any real agent. */
export async function probeContainment(profile: string, target: string): Promise<Probe> {
  try {
    await run('sandbox-exec', ['-p', profile, 'cat', target]);
    return { ok: false, reason: `the read of ${target} was not refused, so containment does not protect it` };
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    const stderr = error instanceof Error && 'stderr' in error && typeof error.stderr === 'string' ? error.stderr : '';
    if (code === 'ENOENT') return { ok: false, reason: 'sandbox-exec is not available here (containment needs macOS)' };
    if (/not permitted|denied/i.test(stderr)) return { ok: true };
    return { ok: false, reason: `the probe failed for another reason than a refused read: ${stderr.trim() || String(error)}` };
  }
}
