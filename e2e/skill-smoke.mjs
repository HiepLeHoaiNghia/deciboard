// node e2e/skill-smoke.mjs   (needs `pnpm run build`)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { check, results } from './e2e-kit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist/cli.mjs');
const source = readFileSync(join(root, '.agents/skills/deciboard/SKILL.md'), 'utf8');
const work = mkdtempSync(join(tmpdir(), 'deciboard-skill-e2e-'));
const project = join(work, 'project');
const home = join(work, 'home');
mkdirSync(project);
mkdirSync(home);
const run = (...args) => spawnSync(process.execPath, [cli, 'skill', 'install', ...args], { cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: join(home, '.claude'), CODEX_HOME: join(home, '.codex') }, encoding: 'utf8' });
const files = ['.claude/skills/deciboard/SKILL.md', '.agents/skills/deciboard/SKILL.md'];

try {
  const first = run();
  check(first.status === 0 && files.every((file) => first.stdout.includes(file)), 'skill install writes both files and says which');
  check(files.every((file) => readFileSync(join(project, file), 'utf8') === source), 'each file is the SKILL.md of the repository, byte for byte');
  check(!existsSync(join(home, '.claude')), 'nothing was written into the home folder');
  check(/unchanged/i.test(run().stdout), 'a second install says unchanged');
  writeFileSync(join(project, files[0]), 'my own version\n');
  const refused = run();
  check(refused.status === 1 && refused.stderr.includes('--force') && readFileSync(join(project, files[0]), 'utf8') === 'my own version\n', 'an edited file is refused with exit 1 and left as it is');
  check(run('--force').status === 0 && readFileSync(join(project, files[0]), 'utf8') === source, '--force writes over it');
  const global = run('--global');
  check(global.status === 0 && files.every((file) => readFileSync(join(home, file), 'utf8') === source), '--global writes into the home folder');
  const help = spawnSync(process.execPath, [cli, 'skill'], { encoding: 'utf8' });
  check(help.status === 2 && help.stderr.includes('Usage: deciboard skill install'), 'skill with nothing to do exits 2 with the usage');
} catch (error) {
  check(false, `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
}
rmSync(work, { recursive: true, force: true });
const failed = results.filter((r) => !r.ok);
console.log(`\nSkill smoke: ${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length > 0 ? 1 : 0);
