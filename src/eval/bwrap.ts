import type { BuiltCommand } from './adapters';
import type { ProfileOptions } from './containment';

/**
 * Builds bwrap (bubblewrap) arguments for Linux containment.
 * Binds root as ro or dev-binds, creates empty tmpfs or binds allowed/denied folders.
 */
export function bwrapArgs(paths: string[], options: ProfileOptions = {}): string[] {
  const { hide = [], allowed = [] } = options;
  const args: string[] = [
    '--ro-bind', '/', '/',
    '--dev', '/dev',
    '--proc', '/proc',
    '--tmpfs', '/tmp'
  ];

  for (const p of paths) {
    args.push('--tmpfs', p);
  }

  for (const h of hide) {
    args.push('--tmpfs', h);
  }

  for (const a of allowed) {
    args.push('--bind', a, a);
  }

  return args;
}

/** Wraps a command with bwrap if on Linux. */
export function wrapBwrap(built: BuiltCommand, args: string[]): BuiltCommand {
  return {
    command: 'bwrap',
    args: [...args, '--', built.command, ...built.args],
    env: built.env
  };
}
