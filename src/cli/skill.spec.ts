// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseArgs } from './args';
import { installSkill, SETUP_SKILL_MD, SKILL_FILES, SKILL_MD, SKILL_TEXT } from './skill';
import { USAGE } from './usage';

const root = join(import.meta.dirname, '../..');
const file = readFileSync(join(root, '.agents/skills/deciboard/SKILL.md'), 'utf8');

/** The lines `npx deciboard ...` of the fenced blocks of the skill, made into a command line `parseArgs` can read. */
const commandsOf = (text: string): string[] =>
  [...text.matchAll(/```sh\n([\s\S]*?)```/g)]
    .flatMap((block) => block[1].split('\n'))
    .map((line) => line.trim())
    .filter((line) => line.startsWith('npx deciboard '))
    .map((line) => line.replace(/\s+#.*$/, '').replace(/\s+>\s+\S+$/, ''));

const argvOf = (command: string): string[] =>
  command
    .replace(/^npx deciboard /, '')
    .split(/\s+/)
    .map((word) => (word.includes('|') ? word.split('|')[0] : word))
    .map((word) => word.replace(/^\[(.*)\]$/, '$1').replace(/<[^>]*>/g, 'x'));

describe('the skill file', () => {
  it('K1: it is a skill: a name, a description that fits, and a body a reader finishes', () => {
    const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(file) ?? [];
    expect(head, 'frontmatter').toBeTruthy();
    expect(head).toMatch(/^name: deciboard$/m);
    const description = /^description: (.*)$/m.exec(head)?.[1] ?? '';
    expect(description.length).toBeGreaterThan(40);
    expect(description.length).toBeLessThanOrEqual(1024);
    expect(body.split('\n').length).toBeLessThanOrEqual(140);
  });

  it('K1: it names the three kinds of round and every command it teaches', () => {
    for (const word of ['architecture', 'database', 'ui']) expect(file, word).toContain(word);
    for (const command of ['open', 'ask', 'validate', 'schema', 'example', 'history', 'export', 'share']) {
      expect(file, command).toContain(`npx deciboard ${command}`);
    }
    expect(file).toContain('deciboard_present_round');
  });

  it('K2: every command line in it is one the command line parser accepts', () => {
    const commands = commandsOf(file);
    expect(commands.length).toBeGreaterThanOrEqual(8);
    for (const command of commands) {
      const parsed = parseArgs(argvOf(command));
      expect(parsed.kind, `${command} -> ${argvOf(command).join(' ')}`).not.toBe('error');
    }
  });

  it('K3: it says not to ask multiple choice in chat, to use one blocking command, to wait, and the exit codes are the CLI’s', () => {
    expect(file).toMatch(/never ask[^.]*multiple[- ]choice[^.]*chat/i);
    expect(file).toMatch(/one blocking command/i);
    expect(file).toMatch(/do not (continue|implement)[^.]*(until|before)[^.]*(back|answer)/i);
    for (const code of ['0', '1', '2', '3', '4', '5', '6']) expect(file, `exit ${code}`).toMatch(new RegExp(`\\b${code}\\b`));
    for (const text of ['--reuse', '--fresh']) {
      expect(USAGE).toContain(text);
      expect(file).toContain(text);
    }
  });

  it('K4: the copy inside the command is the file, byte for byte', () => {
    expect(SKILL_MD).toBe(file);
  });

  it('P1: the package ships the file', () => {
    const { files } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { files: string[] };
    expect(files).toContain('.agents/skills/deciboard');
  });
});

describe('installing the skill', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deci-skill-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('I1: it writes both skills for Claude Code and for the shared folder, into the folder it is given', () => {
    const result = installSkill({ targetDir: dir });
    expect(SKILL_FILES).toEqual([
      '.claude/skills/deciboard/SKILL.md',
      '.agents/skills/deciboard/SKILL.md',
      '.claude/skills/deciboard-setup/SKILL.md',
      '.agents/skills/deciboard-setup/SKILL.md'
    ]);
    expect(result.written).toEqual([...SKILL_FILES]);
    for (const relative of SKILL_FILES) expect(readFileSync(join(dir, relative), 'utf8')).toBe(SKILL_TEXT[relative]);
    expect(SKILL_TEXT[SKILL_FILES[0]]).toBe(SKILL_MD);
    expect(SKILL_TEXT[SKILL_FILES[2]]).toBe(SETUP_SKILL_MD);
    expect(SETUP_SKILL_MD).toMatch(/^---\nname: deciboard-setup\n/);
    expect(result.unchanged).toEqual([]);
    expect(result.refused).toEqual([]);
  });

  it('I2: running it again changes nothing and says so', () => {
    installSkill({ targetDir: dir });
    const again = installSkill({ targetDir: dir });
    expect(again.written).toEqual([]);
    expect(again.unchanged).toEqual([...SKILL_FILES]);
  });

  it('I2: a file that someone edited is refused and left as it is; --force writes over it', () => {
    installSkill({ targetDir: dir });
    const mine = join(dir, SKILL_FILES[0]);
    writeFileSync(mine, '# my own version\n');
    const refused = installSkill({ targetDir: dir });
    expect(refused.refused).toEqual([SKILL_FILES[0]]);
    expect(refused.unchanged).toEqual(SKILL_FILES.slice(1));
    expect(readFileSync(mine, 'utf8')).toBe('# my own version\n');
    const forced = installSkill({ targetDir: dir, force: true });
    expect(forced.written).toEqual([SKILL_FILES[0]]);
    expect(readFileSync(mine, 'utf8')).toBe(SKILL_MD);
    expect(readFileSync(`${mine}.bak`, 'utf8')).toBe('# my own version\n');
  });

  it('I2: a folder that is in the way of the file is an error that names it, not a half install', () => {
    mkdirSync(join(dir, SKILL_FILES[0]), { recursive: true });
    expect(() => installSkill({ targetDir: dir })).toThrow(/SKILL\.md/);
  });
});
