import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { symlinkOnWay } from './safe-path';

// The one source of each skill is the file in the repository; the build puts its text in the command.
import skill from '../../.agents/skills/deciboard/SKILL.md?raw';
import setupSkill from '../../.agents/skills/deciboard-setup/SKILL.md?raw';

/** The skill that tells an agent how to put a decision on the board. */
export const SKILL_MD: string = skill;
/** The skill an agent follows when it is asked to install, check or update Deciboard. */
export const SETUP_SKILL_MD: string = setupSkill;

/** Where the skills go, relative to the project folder or the home folder: the places Claude Code reads, and the shared ones. */
export const SKILL_FILES = [
  '.claude/skills/deciboard/SKILL.md',
  '.agents/skills/deciboard/SKILL.md',
  '.claude/skills/deciboard-setup/SKILL.md',
  '.agents/skills/deciboard-setup/SKILL.md'
] as const;

/** The text each place holds. */
export const SKILL_TEXT: Record<(typeof SKILL_FILES)[number], string> = {
  '.claude/skills/deciboard/SKILL.md': SKILL_MD,
  '.agents/skills/deciboard/SKILL.md': SKILL_MD,
  '.claude/skills/deciboard-setup/SKILL.md': SETUP_SKILL_MD,
  '.agents/skills/deciboard-setup/SKILL.md': SETUP_SKILL_MD
};

export interface SkillInstall {
  written: string[];
  unchanged: string[];
  /** A file that is there and is not this skill: left as it is, unless `force` was given. */
  refused: string[];
  /** A place that is, or sits under, a symbolic link of the project: not written. */
  unsafe: string[];
}

/** Writes the skill into `targetDir`. A file that is already the skill is left alone; one that someone changed is refused, unless `force`. */
export function installSkill(options: { targetDir: string; force?: boolean; resolve?: (relPath: string) => string; /** Only these places (relative paths); every place when absent. */ only?: readonly string[]; /** Writing into a project: a place behind a symbolic link is left alone. */ inProject?: boolean }): SkillInstall {
  const result: SkillInstall = { written: [], unchanged: [], refused: [], unsafe: [] };
  for (const relative of SKILL_FILES.filter((place) => !options.only || options.only.includes(place))) {
    const path = options.resolve ? options.resolve(relative) : join(options.targetDir, relative);
    if (options.inProject && symlinkOnWay(options.targetDir, path)) {
      result.unsafe.push(relative);
      continue;
    }
    if (existsSync(path)) {
      let current: string;
      try {
        current = readFileSync(path, 'utf8');
      } catch (error) {
        throw new Error(`Cannot read ${relative}: ${error instanceof Error ? error.message : String(error)} (it is in the way of SKILL.md).`);
      }
      if (current === SKILL_TEXT[relative]) {
        result.unchanged.push(relative);
        continue;
      }
      if (!options.force) {
        result.refused.push(relative);
        continue;
      }
      if (!existsSync(`${path}.bak`)) copyFileSync(path, `${path}.bak`);
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, SKILL_TEXT[relative], 'utf8');
    result.written.push(relative);
  }
  return result;
}

/** Whether each place the skill goes holds this skill (`current`), another text (`outdated`: someone edited it, or an older one) or nothing (`missing`). */
export function skillStatus(dir: string, resolve: (relPath: string) => string = (relPath) => join(dir, relPath)): Array<{ relPath: string; state: 'missing' | 'outdated' | 'current' }> {
  return SKILL_FILES.map((relPath) => {
    const path = resolve(relPath);
    if (!existsSync(path)) return { relPath, state: 'missing' as const };
    return { relPath, state: readFileSync(path, 'utf8') === SKILL_TEXT[relPath] ? ('current' as const) : ('outdated' as const) };
  });
}
