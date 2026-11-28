import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

/** The folders that hold the user-level files: Claude Code and Codex move theirs with `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. */
export type UserPaths = { home: string; claudeDir: string; codexDir: string };

export const userPathsFrom = (env: NodeJS.ProcessEnv, home: string): UserPaths => ({
  home,
  claudeDir: env.CLAUDE_CONFIG_DIR || join(home, '.claude'),
  codexDir: env.CODEX_HOME || join(home, '.codex')
});

/**
 * Some hosts (Orca) write the Claude Code rule file again at every start as one line, `@~/.claude/CLAUDE.md`: the rules are in the
 * file it imports, and a block written beside that line would be wiped. The imported file, one level, or `undefined` when the file is
 * anything else.
 */
const importedBy = (file: string, home: string): string | undefined => {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const target = lines.length === 1 ? /^@(\S+)$/.exec(lines[0])?.[1] : undefined;
  if (target === undefined) return undefined;
  return target.startsWith('~/') ? join(home, target.slice(2)) : isAbsolute(target) ? target : resolve(dirname(file), target);
};

/** Where a user-level file really is, from its path relative to the home folder (`.claude/CLAUDE.md`). */
export const resolveUserPath =
  (paths: UserPaths) =>
  (relPath: string): string => {
    if (relPath === '.claude/CLAUDE.md') {
      const file = join(paths.claudeDir, 'CLAUDE.md');
      return importedBy(file, paths.home) ?? file;
    }
    return relPath.startsWith('.claude/')
      ? join(paths.claudeDir, relPath.slice('.claude/'.length))
      : relPath.startsWith('.codex/')
        ? join(paths.codexDir, relPath.slice('.codex/'.length))
        : join(paths.home, relPath);
  };
