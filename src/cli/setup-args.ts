export type SetupParsed = { kind: 'setup'; check: boolean; yes: boolean; mcp: boolean } | { kind: 'error'; message: string };

const USAGE = 'Usage: deciboard setup [--check] [--yes] [--no-mcp]';

export function parseSetup(args: string[]): SetupParsed {
  const parsed = { check: false, yes: false, mcp: true };
  for (const flag of args) {
    if (flag === '--check') parsed.check = true;
    else if (flag === '--yes' || flag === '-y') parsed.yes = true;
    else if (flag === '--no-mcp') parsed.mcp = false;
    else return { kind: 'error', message: `${flag.startsWith('-') ? `Unknown option ${flag}.` : `setup takes no argument, not "${flag}".`}\n${USAGE}` };
  }
  if (parsed.check && parsed.yes) return { kind: 'error', message: `--check changes nothing, so --yes has no use with it.\n${USAGE}` };
  return { kind: 'setup', ...parsed };
}
