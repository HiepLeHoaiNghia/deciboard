import { join } from 'node:path';

/** The folders that hold the user-level files: Claude Code and Codex move theirs with `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. */
export type UserPaths = { home: string; claudeDir: string; codexDir: string };

export const userPathsFrom = (env: NodeJS.ProcessEnv, home: string): UserPaths => ({
  home,
  claudeDir: env.CLAUDE_CONFIG_DIR || join(home, '.claude'),
  codexDir: env.CODEX_HOME || join(home, '.codex')
});

/** Where a user-level file really is, from its path relative to the home folder (`.claude/CLAUDE.md`). */
export const resolveUserPath =
  (paths: UserPaths) =>
  (relPath: string): string =>
    relPath.startsWith('.claude/')
      ? join(paths.claudeDir, relPath.slice('.claude/'.length))
      : relPath.startsWith('.codex/')
        ? join(paths.codexDir, relPath.slice('.codex/'.length))
        : join(paths.home, relPath);
