export type SkillParsed = { kind: 'skill'; global: boolean; force: boolean } | { kind: 'error'; message: string };

const USAGE = 'Usage: deciboard skill install [--global] [--force]';
const fail = (message: string): SkillParsed => ({ kind: 'error', message: `${message}\n${USAGE}` });

export function parseSkill(args: string[]): SkillParsed {
  const [first, ...rest] = args;
  if (first !== 'install') return fail(first === undefined ? 'Say what to do with the skill: install.' : `Unknown skill command "${first}": only install exists.`);
  let global = false;
  let force = false;
  for (const flag of rest) {
    if (flag === '--global') global = true;
    else if (flag === '--force') force = true;
    else return fail(flag.startsWith('-') ? `Unknown option ${flag}.` : `install takes no argument, not "${flag}".`);
  }
  return { kind: 'skill', global, force };
}
