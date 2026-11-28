import { homedir } from 'node:os';

import type { Io, Result } from './io';
import { installSkill } from './skill';
import type { SkillParsed } from './skill-args';
import { resolveUserPath, userPathsFrom } from './user-paths';

export function runSkill(args: Extract<SkillParsed, { kind: 'skill' }>, io: Io): Result {
  const targetDir = args.global ? (io.home ?? homedir()) : (io.cwd ?? process.cwd());
  const resolve = args.global && !io.home ? resolveUserPath(userPathsFrom(process.env, homedir())) : undefined;
  try {
    const result = installSkill({ targetDir, force: args.force, resolve, inProject: !args.global });
    for (const file of result.written) io.out(`  + wrote ${file}\n`);
    for (const file of result.unchanged) io.out(`  = ${file} is already this skill (unchanged)\n`);
    if (result.unsafe.length > 0) {
      io.err(`${result.unsafe.map((file) => `  ! ${file} is, or sits under, a symbolic link in this folder: left alone`).join('\n')}\n`);
      return { code: 1 };
    }
    if (result.refused.length > 0) {
      io.err(`${result.refused.map((file) => `  ! ${file} is not this version of the skill (an older one, or one you edited): left as it is`).join('\n')}\nAdd --force to write over ${result.refused.length === 1 ? 'it' : 'them'} (the old file is kept next to it as SKILL.md.bak).\n`);
      return { code: 1 };
    }
    io.out(`The skill is in ${targetDir}. Cursor and Aider do not read skills: use \`deciboard enable\` for them.\n`);
    return { code: 0 };
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}
